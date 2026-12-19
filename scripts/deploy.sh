#!/bin/zsh
# Publish static/dist to Cloudflare Pages. Needs CLOUDFLARE_API_TOKEN and
# CLOUDFLARE_ACCOUNT_ID in .env. Skips quietly if they're not set.
set -euo pipefail
cd "${0:A:h}/.."
set -a; source .env; set +a

if [[ -z "${CLOUDFLARE_API_TOKEN:-}" || -z "${CLOUDFLARE_ACCOUNT_ID:-}" ]]; then
  echo "deploy: Cloudflare credentials not set, skipping"
  exit 0
fi

# Never publish a feed with fewer episodes than the live one: that would
# mean data loss, and podcast apps would drop the missing episodes.
live=$(curl -sf --max-time 30 "${SITE_URL:-https://dccpod.fallowmedia.com}/feed.xml" | grep -c '<item>' || true)
new=$(grep -c '<item>' static/dist/feed.xml || true)
if (( new < live )); then
  echo "deploy: REFUSING, new feed has $new episodes but live feed has $live"
  exit 1
fi
echo "deploy: $live -> $new episodes"

npx wrangler pages deploy static/dist \
  --project-name "${PAGES_PROJECT:-dccpod}" --branch main --commit-dirty=true
