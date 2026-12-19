const { spawn } = require('child_process');
const { FFMPEG } = require('./config');

/**
 * Extracts speech-quality audio (64 kbps mono MP3) from a remote video.
 * Rejects if ffmpeg exits non-zero, with the tail of its stderr.
 */
function extractAudio(videoUrl, outPath, { title, date } = {}) {
	const args = [
		'-hide_banner', '-loglevel', 'error', '-nostdin', '-y',
		'-reconnect', '1', '-reconnect_on_network_error', '1', '-reconnect_delay_max', '30',
		'-i', videoUrl,
		'-vn', '-ac', '1', '-ar', '44100', '-c:a', 'libmp3lame', '-b:a', '64k',
		'-metadata', `title=${title || ''}`,
		'-metadata', 'artist=Dublin City Council',
		'-metadata', 'album=Dublin City Council Meetings',
	];
	if (date) args.push('-metadata', `date=${date.slice(0, 10)}`);
	args.push(outPath);

	return new Promise((resolve, reject) => {
		const proc = spawn(FFMPEG, args, { stdio: ['ignore', 'ignore', 'pipe'] });
		let stderr = '';
		proc.stderr.on('data', d => { stderr = (stderr + d).slice(-4000); });
		proc.on('error', reject);
		proc.on('close', code => {
			if (code === 0) resolve(outPath);
			else reject(new Error(`ffmpeg exited with code ${code}: ${stderr.trim()}`));
		});
	});
}

module.exports = { extractAudio };
