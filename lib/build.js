const path = require('path');
const Eleventy = require('@11ty/eleventy');
const config = require('./config');
const db = require('./db');

/**
 * Refuse to build a feed with malformed audio URLs: a bad build would push
 * broken episodes to every subscriber.
 */
function validate(rows) {
	if (rows.length === 0) throw new Error('Refusing to build: the database has no episodes');
	const prefix = `${config.r2.publicUrl}/`;
	const bad = rows.filter(r =>
		!r.audio_file_url?.startsWith(prefix) ||
		r.audio_file_url.slice(prefix.length).includes('/') ||
		!r.size || !r.title || !r.isoDate
	);
	if (bad.length) {
		throw new Error(`Refusing to build: ${bad.length} malformed row(s), e.g. ${JSON.stringify(bad[0])}`);
	}
}

async function build() {
	validate(db.all());
	db.close();
	const elev = new Eleventy(
		path.join(config.ROOT, 'static/src'),
		path.join(config.ROOT, 'static/dist'),
		{ quietMode: true, configPath: path.join(config.ROOT, '.eleventy.js') },
	);
	await elev.write();
}

module.exports = { build, validate };

if (require.main === module) {
	build().then(() => console.log('Site built.'), err => { console.error(err.message); process.exit(1); });
}
