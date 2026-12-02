#!/usr/bin/env python3
"""Compare local HEAD vs GitHub origin/main by git blob SHA.

Writes scripts/sync-status.json with:
  pushed    : paths whose remote blob SHA matches local
  missing   : paths not on remote at all
  mismatched: paths on remote with a DIFFERENT blob sha than local
Binary originals (public images, lock files) are excluded: they travel via
assets.b64/ and are expected to be absent as raw files on remote.
Prints a compact summary + the first N pending paths.
"""
import json
import subprocess
from pathlib import Path

ROOT = Path("/home/z/my-project")
STATUS = ROOT / "scripts" / "sync-status.json"

RAW_BINARIES = {
    "public/demo/bread.jpg", "public/demo/hero-shop-phone.jpg",
    "public/demo/icons/icon-192.png", "public/demo/icons/icon-512.png",
    "public/demo/node-canvas-preview.jpg", "public/demo/skincare.jpg",
    "public/demo/sneakers.jpg", "public/icons/apple-touch-icon.png",
    "public/icons/icon-192.png", "public/icons/icon-512.png",
    "public/icons/maskable-512.png", "public/screenshots/mini-shop-desktop.png",
    "public/screenshots/mini-shop-mobile.png", "public/screenshots/shopflow-desktop.png",
    "public/uploads/logo-s4wg6xnp-4823d1.png", "public/uploads/logo-y4qpsg3f-238c5d.png",
    "package-lock.json", "bun.lock",
}

subprocess.run(["git", "fetch", "origin", "main"], cwd=ROOT, capture_output=True)

def tree(ref):
    out = subprocess.check_output(["git", "ls-tree", "-r", ref], cwd=ROOT, text=True)
    m = {}
    for line in out.splitlines():
        meta, path = line.split("\t", 1)
        sha = meta.split()[2]
        m[path] = sha
    return m

remote, local = tree("origin/main"), tree("HEAD")
pushed, missing, mismatched = [], [], []
for path, sha in local.items():
    if path in RAW_BINARIES:
        continue
    r = remote.get(path)
    if r is None:
        missing.append(path)
    elif r == sha:
        pushed.append(path)
    else:
        mismatched.append(path)

STATUS.write_text(json.dumps({
    "pushed": sorted(pushed), "missing": sorted(missing),
    "mismatched": sorted(mismatched),
}, indent=1))
print(f"pushed={len(pushed)}  missing={len(missing)}  mismatched={len(mismatched)}")
if mismatched:
    print("MISMATCHED:", *mismatched, sep="\n  ")
show = int((Path(__file__).args[0] if False else 0) or 0)
