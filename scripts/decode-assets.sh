#!/usr/bin/env bash
# Materialize real files from the assets.b64/ mirror.
#
# Binary assets and the lock files cannot travel through the GitHub contents
# API as raw bytes, so this repository stores them base64-encoded under
# assets.b64/ in numbered chunks (*.b64.00, *.b64.01, ...); lock files are
# additionally gzip-compressed. This script decodes them back to their real
# paths. It runs automatically on `bun install` (postinstall) and is safe to
# re-run: existing targets are never overwritten.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
MIRROR="$ROOT/assets.b64"

if [ ! -d "$MIRROR" ]; then
  echo "decode-assets: no assets.b64 directory, nothing to do"
  exit 0
fi

count=0
skipped=0

# collect unique stems: public/icons/icon-192.png.b64 (from icon-192.png.b64.00 ...)
stems="$(find "$MIRROR" -type f -name '*.b64.[0-9][0-9]' | sed 's/\.[0-9][0-9]$//' | sort -u)"

for stem in $stems; do
  rel="${stem#"$MIRROR"/}"           # e.g. public/icons/icon-192.png.b64
  target="$ROOT/${rel%.b64}"         # e.g. <root>/public/icons/icon-192.png
  if [ -f "$target" ]; then
    skipped=$((skipped + 1))
    continue
  fi
  mkdir -p "$(dirname "$target")"
  tmp="$(mktemp)"
  cat "$stem".[0-9][0-9] | base64 -d > "$tmp"
  if [ "$(head -c 2 "$tmp" | od -An -tx1 | tr -d ' \n')" = "1f8b" ]; then
    gunzip -c "$tmp" > "$target"     # gzip-compressed (lock files)
  else
    mv "$tmp" "$target"              # raw bytes (images)
  fi
  rm -f "$tmp"
  count=$((count + 1))
done

echo "decode-assets: restored $count file(s), $skipped already present"
