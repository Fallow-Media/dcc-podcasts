#!/bin/zsh
# Transcribes the whole back catalogue in 1-hour batches, deploying after each,
# until nothing is left. Safe alongside the scheduled job (shared lock).
# Usage: nohup scripts/backfill-transcripts.sh >> logs/transcripts-backfill.log 2>&1 &
set -uo pipefail
cd "${0:A:h}/.."
export NVM_DIR="$HOME/.nvm"
source "$NVM_DIR/nvm.sh" --no-use
nvm use --silent

while true; do
  out=$(TRANSCRIBE_MAX_MINUTES=60 node transcribe.js 2>&1)
  print -r -- "$out"
  [[ "$out" == *" 0 episode(s) without a transcript."* ]] && { echo "Backfill complete."; break; }
  [[ "$out" == *"Transcribed "* ]] && scripts/deploy.sh
  sleep 30
done
