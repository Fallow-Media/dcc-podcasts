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

npx wrangler pages deploy static/dist \
  --project-name "${PAGES_PROJECT:-dccpod}" --branch main --commit-dirty=true
