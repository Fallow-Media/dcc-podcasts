const fs = require('fs');
const path = require('path');
const config = require('./lib/config');
const db = require('./lib/db');
const r2 = require('./lib/r2');
const { getMeetings, resolveVideoUrl } = require('./lib/source');
const { extractAudio } = require('./lib/audio');
const { build } = require('./lib/build');

const log = (...args) => console.log(new Date().toISOString(), ...args);

// Prevent overlapping runs (e.g. a long catch-up and the scheduled run).
function acquireLock() {
	fs.mkdirSync(path.dirname(config.LOCK_PATH), { recursive: true });
	try {
		fs.writeFileSync(config.LOCK_PATH, String(process.pid), { flag: 'wx' });
	} catch (err) {
		if (err.code !== 'EEXIST') throw err;
		const pid = parseInt(fs.readFileSync(config.LOCK_PATH, 'utf8'), 10);
		try { process.kill(pid, 0); return false; } catch { /* stale lock */ }
		fs.writeFileSync(config.LOCK_PATH, String(process.pid));
	}
	const release = () => { try { fs.unlinkSync(config.LOCK_PATH); } catch {} };
	process.on('exit', release);
	for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => process.exit(130));
	return true;
}

async function processMeeting(m) {
	// The file may already be in R2 from a run that crashed before saving to the DB.
	let size = await r2.head(m.key);

	if (size == null) {
		const videoUrl = await resolveVideoUrl(m.activityId);
		if (!videoUrl) { log(`  not available yet, skipping`); return false; }

		fs.mkdirSync(config.TMP_DIR, { recursive: true });
		const tmpFile = path.join(config.TMP_DIR, m.key);
		try {
			log(`  extracting audio…`);
			await extractAudio(videoUrl, tmpFile, { title: m.title, date: m.isoDate });
			size = fs.statSync(tmpFile).size;
			log(`  uploading ${(size / 1e6).toFixed(1)} MB…`);
			await r2.upload(tmpFile, m.key);
		} finally {
			fs.rmSync(tmpFile, { force: true });
		}
	} else {
		log(`  already in R2, recording in DB`);
	}

	db.insert({
		activity_id: m.activityId,
		audio_file_url: r2.publicUrl(m.key),
		title: m.title,
		link: m.link,
		content: m.content,
		guid: m.guid,
		isoDate: m.isoDate,
		size,
	});
	return true;
}

async function main() {
	if (!acquireLock()) { log('Another run is in progress, exiting.'); return 0; }

	log('Checking for new meetings…');
	const now = new Date();
	const pending = (await getMeetings()).filter(m =>
		!db.has(m.activityId) &&
		// Skip upcoming meetings and ones the council hasn't finished processing.
		(!m.processedDate || m.processedDate <= now)
	);
	const queue = config.MAX_PER_RUN > 0 ? pending.slice(0, config.MAX_PER_RUN) : pending;
	log(`${pending.length} new meeting(s) found, processing ${queue.length}.`);

	let added = 0, failed = 0;
	for (const [i, m] of queue.entries()) {
		log(`[${i + 1}/${queue.length}] ${m.activityId} ${m.title} (${m.isoDate?.slice(0, 10)})`);
		try {
			if (await processMeeting(m)) added++;
		} catch (err) {
			failed++;
			log(`  FAILED: ${err.message}`);
		}
	}

	log(`Added ${added}, failed ${failed}. Building site…`);
	db.close();
	await build();
	log('Done.');
	return failed > 0 ? 1 : 0;
}

if (require.main === module) {
	main().then(code => process.exit(code), err => {
		log('Fatal:', err);
		process.exit(1);
	});
}
