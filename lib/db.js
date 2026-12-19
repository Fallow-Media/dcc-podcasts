const Database = require('better-sqlite3');
const { DB_PATH } = require('./config');

let db;

function open({ readonly = false } = {}) {
	if (db) return db;
	db = new Database(DB_PATH, { readonly });
	if (!readonly) {
		db.pragma('journal_mode = WAL');
		db.exec(`CREATE TABLE IF NOT EXISTS meetings (
			activity_id integer PRIMARY KEY,
			audio_file_url varchar,
			title varchar,
			link varchar,
			content varchar,
			guid varchar,
			isoDate varchar,
			transcript varchar,
			size integer
		)`);
	}
	return db;
}

function has(activityId) {
	return !!open().prepare('SELECT 1 FROM meetings WHERE activity_id = ?').get(activityId);
}

function insert(row) {
	open().prepare(`INSERT INTO meetings
		(activity_id, audio_file_url, title, link, content, guid, isoDate, transcript, size)
		VALUES (@activity_id, @audio_file_url, @title, @link, @content, @guid, @isoDate, @transcript, @size)`)
		.run({ transcript: null, ...row });
}

function all() {
	return open().prepare('SELECT * FROM meetings ORDER BY isoDate DESC').all();
}

function close() {
	if (db) { db.close(); db = undefined; }
}

module.exports = { open, has, insert, all, close };
