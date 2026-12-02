#!/usr/bin/env bash
# ShopFlow <-> GitHub two-way sync.
#
# - local ahead  -> push
# - remote ahead -> pull (fast-forward)
# - diverged     -> rebase local commits on remote, then push
#
# Auth: the token written by scripts/github-device-flow.py lives in
# .github-token (gitignored, chmod 600). It is passed to git through a
# per-invocation credential helper and never appears in remote URLs, logs
# or process listings.
#
# Usage:
#   bash scripts/sync-github.sh            # normal two-way sync
#   bash scripts/sync-github.sh --force    # first publish: replace remote
#                                          # main with local (squared history)
set -euo pipefail
cd "$(dirname "$0")/.."

TOKEN_FILE=".github-token"
if [ ! -f "$TOKEN_FILE" ]; then
  echo "sync: no .github-token — run: python3 scripts/github-device-flow.py start  (then poll)"
  exit 1
fi

run_git() {
  git -c "credential.helper=!f(){ echo username=x-access-token; echo password=\$(cat \"$PWD/$TOKEN_FILE\"); }; f" "$@"
}

run_git fetch origin main

LOCAL="$(git rev-parse HEAD)"
REMOTE="$(git rev-parse origin/main 2>/dev/null || echo "")"

if [ -z "$REMOTE" ]; then
  echo "sync: remote has no main branch — nothing to sync against"
  exit 1
fi

if [ "$LOCAL" = "$REMOTE" ]; then
  echo "sync: already up to date ($LOCAL)"
  exit 0
fi

if [ "${1:-}" = "--force" ]; then
  run_git push --force origin main
  echo "sync: force-published $LOCAL (replaced remote main)"
  exit 0
fi

if git merge-base --is-ancestor origin/main HEAD; then
  run_git push origin main
  echo "sync: pushed $LOCAL -> origin/main"
elif git merge-base --is-ancestor HEAD origin/main; then
  run_git pull --ff-only origin main
  echo "sync: pulled origin/main -> $REMOTE"
else
  run_git pull --rebase origin main
  run_git push origin main
  echo "sync: diverged — rebased local commits onto origin/main and pushed"
fi
