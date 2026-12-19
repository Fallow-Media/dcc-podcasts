const path = require('path');
const fs = require('fs');

const ROOT = path.resolve(__dirname, '..');
require('dotenv').config({ path: path.join(ROOT, '.env'), quiet: true });

function required(name) {
	const value = process.env[name];
	if (!value) throw new Error(`Missing required environment variable ${name}`);
	return value;
}

// launchd runs with a minimal PATH, so look for Homebrew's ffmpeg explicitly.
function findFfmpeg() {
	if (process.env.FFMPEG_PATH) return process.env.FFMPEG_PATH;
	for (const p of ['/opt/homebrew/bin/ffmpeg', '/usr/local/bin/ffmpeg', '/usr/bin/ffmpeg']) {
		if (fs.existsSync(p)) return p;
	}
	return 'ffmpeg';
}

module.exports = {
	ROOT,
	// Kept in data/, away from the root path old commits tracked (a checkout once clobbered it).
	DB_PATH: process.env.DB_PATH || path.join(ROOT, 'data', 'meetings.db'),
	TMP_DIR: process.env.TMP_DIR || path.join(ROOT, 'tmp'),
	LOCK_PATH: path.join(ROOT, 'tmp', 'run.lock'),
	SOURCE_FEED: process.env.SOURCE_FEED || 'https://dublincity.public-i.tv/core/data/7844',
	// 0 = no limit. Useful for testing a single episode.
	MAX_PER_RUN: parseInt(process.env.MAX_PER_RUN || '0', 10),
	FFMPEG: findFfmpeg(),
	// Public base URL of the static site (feed.xml lives here). No trailing slash.
	SITE_URL: (process.env.SITE_URL || 'https://dcc-meetings.netlify.app').replace(/\/+$/, ''),
	r2: {
		get publicUrl() { return required('R2_URL').replace(/\/+$/, ''); },
		get endpoint() { return required('R2_ENDPOINT'); },
		get accessKeyId() { return required('R2_KEY'); },
		get secretAccessKey() { return required('R2_SECRET'); },
		get bucket() { return required('R2_NAME'); },
	},
};
