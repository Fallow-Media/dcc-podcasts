const Parser = require('rss-parser');
const { SOURCE_FEED } = require('./config');

const parser = new Parser({
	timeout: 60_000,
	customFields: { item: ['pi:activity', 'pi:processedDate', 'pi:expiredDate'] },
});

const slugify = text => String(text).toLowerCase()
	.replace(/\s+/g, '-')
	.replace(/[^\w-]+/g, '')
	.replace(/--+/g, '-')
	.replace(/^-+|-+$/g, '');

/** Fetches the council's feed and returns meetings, oldest first. */
async function getMeetings() {
	const feed = await parser.parseURL(SOURCE_FEED);
	return feed.items.map(item => {
		const activityId = parseInt(item['pi:activity'] || item.link.split('/').pop(), 10);
		return {
			activityId,
			title: item.title,
			link: item.link,
			guid: item.guid || item.link,
			content: item.content,
			isoDate: item.isoDate,
			processedDate: item['pi:processedDate'] ? new Date(item['pi:processedDate']) : null,
			expiredDate: item['pi:expiredDate'] ? new Date(item['pi:expiredDate']) : null,
			key: `${activityId}_${slugify(item.title)}.mp3`,
		};
	})
	// Oldest first, so recordings closest to expiry are captured first.
	.sort((a, b) => new Date(a.isoDate) - new Date(b.isoDate));
}

/**
 * Resolves the download redirect to the real video URL without downloading it.
 * Returns null if the council reports the recording as unavailable.
 */
async function resolveVideoUrl(activityId) {
	const res = await fetch(
		`https://dublincity.public-i.tv/core/redirect/download_webcast/${activityId}/video.mp4`,
		{ method: 'HEAD', redirect: 'follow', signal: AbortSignal.timeout(60_000) },
	);
	if (!res.ok || res.url.includes('not-available')) return null;
	return res.url;
}

module.exports = { getMeetings, resolveVideoUrl, slugify };
