# Dublin City Council Meetings podcast

Turns Dublin City Council webcasts into a podcast feed.

1. Reads the council's webcast feed (`https://dublincity.public-i.tv/core/data/7844`).
2. For each processed meeting not yet in `meetings.db`, ffmpeg extracts 64 kbps mono MP3 audio straight from the council's video URL.
3. Uploads the MP3 to Cloudflare R2 (public bucket) and records it in SQLite.
4. Builds the static site and `feed.xml` with Eleventy into `static/dist/`.

The council keeps recordings for about a year, so anything not captured within that window is lost.

## Layout

| Path | Purpose |
| --- | --- |
| `index.js` | Main run: check, convert, upload, build |
| `lib/` | config, db, R2, source feed, ffmpeg, build (with URL validation) |
| `static/src/` | Eleventy templates (`index`, `meetings`, `feed`) |
| `scripts/run.sh` | Scheduled entry point: run, back up DB, deploy |
| `scripts/repair-db.js` | One-off repair from Dec 2026 (doubled URLs, orphaned files) |
| `com.fallowmedia.dcc-podcasts.plist` | launchd job (07:00 and 21:00 daily) |

## Running

```sh
npm run run                 # full run
MAX_PER_RUN=1 npm run run   # process at most one meeting
npm run build               # rebuild site from the DB only
npm run serve               # local preview on :8002
```

Runs are protected by a lock file (`tmp/run.lock`), so a scheduled run exits if one is already in progress.

Database: `data/meetings.db` (not in git). Logs: `logs/run.log`. DB backups (14 days): `backups/`.

`scripts/deploy.sh` refuses to publish a feed with fewer episodes than the live one, and the build refuses an empty database or malformed audio URLs.

## Configuration (`.env`)

```
R2_URL=        # public base URL of the bucket (https://audio.fallowmedia.com)
R2_ENDPOINT=   # S3 API endpoint
R2_KEY=
R2_SECRET=
R2_NAME=       # bucket name
SITE_URL=      # public URL of the static site (default: https://dcc-meetings.netlify.app)
NEW_FEED_URL=  # optional: set after moving the feed (adds itunes:new-feed-url)
```

## Scheduling (Mac mini)

```sh
cp com.fallowmedia.dcc-podcasts.plist ~/Library/LaunchAgents/
launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/com.fallowmedia.dcc-podcasts.plist
launchctl kickstart gui/$(id -u)/com.fallowmedia.dcc-podcasts   # run now
```

## Deploying

If `scripts/deploy.sh` exists and is executable, `run.sh` calls it after each run to publish `static/dist/`.
