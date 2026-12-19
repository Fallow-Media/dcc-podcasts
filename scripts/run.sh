#!/bin/zsh
# Scheduled entry point (launchd): fetch new meetings, deploy, transcribe,
# deploy again, back up the database.
set -euo pipefail
cd "${0:A:h}/.."

export NVM_DIR="$HOME/.nvm"
source "$NVM_DIR/nvm.sh" --no-use
nvm use --silent   # reads .nvmrc

status=0
deploy() {
  if [[ -x scripts/deploy.sh ]]; then scripts/deploy.sh || status=$?; fi
}

# 1. New episodes first, and publish them straight away.
node index.js || status=$?
deploy

# 2. Transcribe what's missing, newest first, for up to 2 hours.
#    (Exits at once if a longer backfill run holds the transcription lock.)
TRANSCRIBE_MAX_MINUTES=120 node transcribe.js || status=$?
deploy

# Keep 14 days of database backups.
mkdir -p backups
sqlite3 data/meetings.db ".backup 'backups/meetings-$(date +%F).db'"
ls -1t backups/meetings-*.db | tail -n +15 | xargs rm -f --

exit $status
