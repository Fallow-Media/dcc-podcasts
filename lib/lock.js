const fs = require('fs');
const path = require('path');

/**
 * Takes an exclusive lock file, clearing it if the process that held it is gone.
 * Returns false if another live process holds it. Released on exit.
 */
function acquireLock(lockPath) {
	fs.mkdirSync(path.dirname(lockPath), { recursive: true });
	try {
		fs.writeFileSync(lockPath, String(process.pid), { flag: 'wx' });
	} catch (err) {
		if (err.code !== 'EEXIST') throw err;
		const pid = parseInt(fs.readFileSync(lockPath, 'utf8'), 10);
		try { process.kill(pid, 0); return false; } catch { /* stale lock */ }
		fs.writeFileSync(lockPath, String(process.pid));
	}
	const release = () => {
		try {
			if (fs.readFileSync(lockPath, 'utf8') === String(process.pid)) fs.unlinkSync(lockPath);
		} catch {}
	};
	process.on('exit', release);
	for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => process.exit(130));
	return true;
}

module.exports = { acquireLock };
