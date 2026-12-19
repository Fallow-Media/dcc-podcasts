#!/bin/zsh
# Scheduled entry point (launchd): fetch new meetings, build the site,
# back up the database, and deploy if a deploy script is configured.
set -euo pipefail
cd "${0:A:h}/.."

export NVM_DIR="$HOME/.nvm"
source "$NVM_DIR/nvm.sh" --no-use
nvm use --silent   # reads .nvmrc

status=0
node index.js || status=$?

# Keep 14 days of database backups.
mkdir -p backups
sqlite3 data/meetings.db ".backup 'backups/meetings-$(date +%F).db'"
ls -1t backups/meetings-*.db | tail -n +15 | xargs rm -f --

# Deploy the built site (only if configured; see README).
if [[ -x scripts/deploy.sh ]]; then
  scripts/deploy.sh || status=$?
fi

exit $status
