/**
 * One-off repair (Dec 2026):
 *  1. Fix audio_file_url values where the R2 base URL was prepended twice.
 *  2. Add DB rows for MP3s that are in R2 but missing from the DB, recovering
 *     title and date from the council's webcast page.
 * Safe to re-run. Pass --dry-run to only report.
 */
const { ListObjectsV2Command, S3Client } = require('@aws-sdk/client-s3');
const config = require('../lib/config');
const db = require('../lib/db');

const dryRun = process.argv.includes('--dry-run');
const base = config.r2.publicUrl;

function fixDoubledUrls() {
	const conn = db.open();
	const doubled = `${base}/${base}/`;
	const rows = conn.prepare('SELECT activity_id, audio_file_url FROM meetings WHERE audio_file_url LIKE ?')
		.all(`${doubled}%`);
	console.log(`Doubled URLs: ${rows.length}`);
	if (!dryRun) {
		conn.prepare('UPDATE meetings SET audio_file_url = replace(audio_file_url, ?, ?) WHERE audio_file_url LIKE ?')
			.run(doubled, `${base}/`, `${doubled}%`);
	}
}

const MONTHS = ['january','february','march','april','may','june','july','august','september','october','november','december'];

// Page title looks like "Monthly Council Meeting - Monday 1 December 2025, 6:15pm - Dublin City Council Webcasting"
async function fetchMeetingInfo(activityId) {
	const link = `https://dublincity.public-i.tv/core/portal/webcast_interactive/${activityId}`;
	const html = await (await fetch(link)).text();
	const t = html.match(/<title>([^<]+)<\/title>/)?.[1]?.trim();
	const m = t?.match(/^(.*) - \w+ (\d{1,2}) (\w+) (\d{4}), (\d{1,2}):(\d{2})(am|pm) - /i);
	if (!m) throw new Error(`Could not parse title for ${activityId}: ${t}`);
	const [, title, day, monthName, year, h, min, ampm] = m;
	let hour = parseInt(h, 10) % 12 + (ampm.toLowerCase() === 'pm' ? 12 : 0);
	const month = MONTHS.indexOf(monthName.toLowerCase());
	// Dates in Nov–Feb are GMT, so local time equals UTC for these meetings.
	const date = new Date(Date.UTC(+year, month, +day, hour, +min));
	const dd = String(day).padStart(2, '0'), mm = String(month + 1).padStart(2, '0');
	const time = `${h}.${min} ${ampm.toLowerCase()}`;
	return { title, link, isoDate: date.toISOString(), content: `${title}\n${dd}/${mm}/${year} ${time}` };
}

async function recoverOrphans() {
	const s3 = new S3Client({
		region: 'auto', endpoint: config.r2.endpoint,
		credentials: { accessKeyId: config.r2.accessKeyId, secretAccessKey: config.r2.secretAccessKey },
	});
	const objects = [];
	let token;
	do {
		const res = await s3.send(new ListObjectsV2Command({ Bucket: config.r2.bucket, ContinuationToken: token }));
		objects.push(...(res.Contents || []));
		token = res.NextContinuationToken;
	} while (token);

	const orphans = objects.filter(o => o.Key.endsWith('.mp3') && !db.has(parseInt(o.Key.split('_')[0], 10)));
	console.log(`Orphaned MP3s: ${orphans.length}`);
	for (const o of orphans) {
		const activityId = parseInt(o.Key.split('_')[0], 10);
		const info = await fetchMeetingInfo(activityId);
		console.log(`  ${o.Key} -> ${info.title} @ ${info.isoDate}`);
		if (!dryRun) {
			db.insert({
				activity_id: activityId,
				audio_file_url: `${base}/${o.Key}`,
				title: info.title,
				link: info.link,
				guid: info.link,
				content: info.content,
				isoDate: info.isoDate,
				size: o.Size,
			});
		}
	}
}

(async () => {
	fixDoubledUrls();
	await recoverOrphans();
	db.close();
	console.log(dryRun ? 'Dry run, nothing changed.' : 'Done.');
})().catch(err => { console.error(err); process.exit(1); });
