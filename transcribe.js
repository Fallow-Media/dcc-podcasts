/**
 * Transcribes meetings held since config.whisper.since that don't have a
 * transcript yet, newest first, with
 * whisper.cpp. Writes data/transcripts/<activity_id>.{vtt,txt}; the site build
 * publishes them. Separate lock from index.js, so a long backlog never blocks
 * new episodes. Set TRANSCRIBE_MAX_MINUTES to bound a run.
 */
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const config = require('./lib/config');
const db = require('./lib/db');
const { acquireLock } = require('./lib/lock');
const { build } = require('./lib/build');

const log = (...args) => console.log(new Date().toISOString(), ...args);

// Whisper copies the prompt's style, so it's written as punctuated speech.
const PROMPT = "Welcome to this meeting of Dublin City Council. Thank you, Chair. I'd like to " +
	"support Councillor Ryan's motion on the Section 183 disposal, which will cost €2.5 million.";

function run(cmd, args) {
	return new Promise((resolve, reject) => {
		const proc = spawn(cmd, args, { stdio: ['ignore', 'ignore', 'pipe'] });
		let stderr = '';
		proc.stderr.on('data', d => { stderr = (stderr + d).slice(-4000); });
		proc.on('error', reject);
		proc.on('close', code => code === 0
			? resolve()
			: reject(new Error(`${path.basename(cmd)} exited with code ${code}: ${stderr.trim()}`)));
	});
}

// Whisper hears "euro" amounts as sterling; sterling almost never comes up here.
const fixText = s => s.replace(/£/g, '€');

async function transcribe(row) {
	const tmpBase = path.join(config.TMP_DIR, `transcribe-${row.activity_id}`);
	const wav = `${tmpBase}.wav`;
	try {
		// whisper.cpp wants 16 kHz mono PCM.
		await run(config.FFMPEG, ['-hide_banner', '-loglevel', 'error', '-nostdin', '-y',
			'-i', row.audio_file_url, '-ar', '16000', '-ac', '1', '-c:a', 'pcm_s16le', wav]);
		await run(config.whisper.bin, [
			'-m', config.whisper.model,
			'--vad', '--vad-model', config.whisper.vadModel,
			// Re-send the prompt with every window and keep only a little previous
			// text: the default full context lets a bad stretch snowball into
			// unpunctuated fragments on long meetings; no context at all loses
			// capitalisation and punctuation in places.
			'-l', 'en', '-t', '8', '-np', '--carry-initial-prompt', '--max-context', '64',
			'--prompt', PROMPT,
			'-ovtt', '-otxt', '-of', tmpBase,
			wav,
		]);
		fs.mkdirSync(config.TRANSCRIPTS_DIR, { recursive: true });
		for (const ext of ['vtt', 'txt']) {
			const text = fixText(fs.readFileSync(`${tmpBase}.${ext}`, 'utf8'));
			if (ext === 'txt' && text.trim().length < 200) throw new Error('transcript suspiciously short');
			// Write then rename, so a half-written file is never published.
			const dest = path.join(config.TRANSCRIPTS_DIR, `${row.activity_id}.${ext}`);
			fs.writeFileSync(`${dest}.part`, text);
			fs.renameSync(`${dest}.part`, dest);
		}
	} finally {
		for (const ext of ['wav', 'vtt', 'txt']) fs.rmSync(`${tmpBase}.${ext}`, { force: true });
	}
}

/**
 * Share of cue lines with capitals or punctuation in the worst 200-cue window.
 * Healthy transcripts score ~0.95+; Whisper's drift into fragments scores < 0.5.
 */
function worstWindowQuality(vtt) {
	const lines = vtt.split('\n').filter(l => l.trim() && !l.includes('-->') && l !== 'WEBVTT');
	const ok = lines.map(l => /[A-Z.,?!]/.test(l) ? 1 : 0);
	const W = 200;
	if (ok.length < W) return ok.reduce((a, b) => a + b, 0) / Math.max(ok.length, 1);
	let sum = ok.slice(0, W).reduce((a, b) => a + b, 0), worst = sum;
	for (let i = W; i < ok.length; i++) { sum += ok[i] - ok[i - W]; worst = Math.min(worst, sum); }
	return worst / W;
}

const hasTranscript = id => fs.existsSync(path.join(config.TRANSCRIPTS_DIR, `${id}.vtt`));

async function main() {
	if (!acquireLock(config.TRANSCRIBE_LOCK_PATH)) { log('Transcription already running, exiting.'); return 0; }
	for (const f of [config.whisper.bin, config.whisper.model, config.whisper.vadModel]) {
		if (!fs.existsSync(f)) throw new Error(`Missing ${f}`);
	}

	const since = new Date(config.whisper.since);
	const pending = db.all() // newest first
		.filter(r => new Date(r.isoDate) >= since && !hasTranscript(r.activity_id));
	db.close();
	log(`${pending.length} episode(s) since ${config.whisper.since} without a transcript.`);

	const deadline = config.whisper.maxMinutes > 0 ? Date.now() + config.whisper.maxMinutes * 60_000 : Infinity;
	let done = 0, failed = 0;
	for (const [i, row] of pending.entries()) {
		if (Date.now() > deadline) { log('Time budget reached, stopping.'); break; }
		const started = Date.now();
		log(`[${i + 1}/${pending.length}] ${row.activity_id} ${row.title} (${row.isoDate.slice(0, 10)})`);
		try {
			await transcribe(row);
			done++;
			const q = worstWindowQuality(fs.readFileSync(path.join(config.TRANSCRIPTS_DIR, `${row.activity_id}.vtt`), 'utf8'));
			log(`  done in ${((Date.now() - started) / 60_000).toFixed(1)} min, quality ${q.toFixed(2)}${q < 0.7 ? '  QUALITY WARNING: check this transcript' : ''}`);
		} catch (err) {
			failed++;
			log(`  FAILED: ${err.message}`);
		}
	}

	if (done > 0) {
		log(`Transcribed ${done}, failed ${failed}. Building site…`);
		await build();
	}
	log('Done.');
	return failed > 0 ? 1 : 0;
}

module.exports = { worstWindowQuality };

if (require.main === module) {
	main().then(code => process.exit(code), err => { log('Fatal:', err); process.exit(1); });
}
