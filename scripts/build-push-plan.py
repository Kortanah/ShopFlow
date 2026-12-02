#!/usr/bin/env python3
"""
Build the GitHub push plan for the ShopFlow repository.
Groups tracked files into batches that respect MCP push_files payload limits.
Output: /home/z/my-project/scripts/github-push-plan.json
"""
import json
import subprocess
import os
from pathlib import Path

ROOT = Path("/home/z/my-project")

def tracked_files():
    out = subprocess.check_output(["git", "ls-files"], cwd=ROOT, text=True)
    return [line.strip() for line in out.splitlines() if line.strip()]

def is_binary(path: Path) -> bool:
    try:
        with open(path, "rb") as f:
            chunk = f.read(8192)
        return b"\x00" in chunk
    except FileNotFoundError:
        return False

files = tracked_files()
text_files, bin_files = [], []
for rel in files:
    p = ROOT / rel
    if not p.exists():
        print(f"WARN missing on disk: {rel}")
        continue
    size = p.stat().st_size
    (bin_files if is_binary(p) else text_files).append((rel, size))

# Batch rules:
#  - single-file batch for anything >= 100 KB
#  - otherwise <= 15 files and <= 90 KB per batch (JSON overhead margin)
MAX_FILES = 15
MAX_BYTES = 90 * 1024

def make_batches(items):
    batches, cur, cur_bytes = [], [], 0
    for rel, size in sorted(items, key=lambda x: x[0]):
        if size >= 100 * 1024:
            if cur:
                batches.append(cur)
                cur, cur_bytes = [], 0
            batches.append([(rel, size)])
            continue
        if cur and (len(cur) >= MAX_FILES or cur_bytes + size > MAX_BYTES):
            batches.append(cur)
            cur, cur_bytes = [], 0
        cur.append((rel, size))
        cur_bytes += size
    if cur:
        batches.append(cur)
    return batches

text_batches = make_batches(text_files)
bin_batches = make_batches(bin_files)

plan = {
    "repo": "Kortanah/shopflow",
    "branch": "main",
    "total_files": len(files),
    "text_files": len(text_files),
    "binary_files": len(bin_files),
    "text_batches": [{ "files": [r for r, _ in b], "bytes": sum(s for _, s in b) } for b in text_batches],
    "binary_batches": [{ "files": [r for r, _ in b], "bytes": sum(s for _, s in b) } for b in bin_batches],
}

out = ROOT / "scripts" / "github-push-plan.json"
out.write_text(json.dumps(plan, indent=2))
print(f"text: {len(text_files)} files in {len(text_batches)} batches")
print(f"binary: {len(bin_files)} files in {len(bin_batches)} batches")
print("binary files:")
for rel, size in bin_files:
    print(f"  {rel}  {size/1024:.0f} KB")
print(f"\nplan written to {out}")
