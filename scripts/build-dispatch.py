#!/usr/bin/env python3
"""Group tracked files into subagent dispatch batches for the GitHub push."""
import json
import subprocess
from pathlib import Path

ROOT = Path("/home/z/my-project")

RAW_BINARIES = {
    "public/demo/bread.jpg", "public/demo/hero-shop-phone.jpg",
    "public/demo/icons/icon-192.png", "public/demo/icons/icon-512.png",
    "public/demo/node-canvas-preview.jpg", "public/demo/skincare.jpg",
    "public/demo/sneakers.jpg", "public/icons/apple-touch-icon.png",
    "public/icons/icon-192.png", "public/icons/icon-512.png",
    "public/icons/maskable-512.png", "public/screenshots/mini-shop-desktop.png",
    "public/screenshots/mini-shop-mobile.png", "public/screenshots/shopflow-desktop.png",
    "public/uploads/logo-s4wg6xnp-4823d1.png", "public/uploads/logo-y4qpsg3f-238c5d.png",
    "package-lock.json", "bun.lock",  # travel via assets.b64 (gzip+b64)
}

def sh(*args):
    return subprocess.check_output(args, cwd=ROOT, text=True)

entries = {}  # path -> blob sha
for line in sh("git", "ls-tree", "-r", "main").splitlines():
    meta, path = line.split("\t", 1)
    sha = meta.split()[2]
    entries[path] = sha

text, assets = [], []
for path, sha in entries.items():
    p = ROOT / path
    if path.startswith("assets.b64/"):
        assets.append((path, sha, p.stat().st_size))
    elif path in RAW_BINARIES:
        continue  # not pushed at its real path
    else:
        text.append((path, sha, p.stat().st_size))

# --- text agents: <= 70 KB content per agent ---
text.sort()
agents, cur, cur_bytes = [], [], 0
for path, sha, size in text:
    if cur and (cur_bytes + size > 70 * 1024 or len(cur) >= 35):
        agents.append(cur); cur, cur_bytes = [], 0
    cur.append({"path": path, "sha": sha, "bytes": size})
    cur_bytes += size
if cur: agents.append(cur)

# --- asset agents: group parts by target, <= 3 parts per agent ---
by_target = {}
for path, sha, size in sorted(assets):
    stem = path.rsplit(".", 1)[0]  # strip .00/.01
    by_target.setdefault(stem, []).append({"path": path, "sha": sha, "bytes": size})
asset_agents, cur = [], []
for stem in sorted(by_target):
    parts = by_target[stem]
    # split a target's parts across agents in groups of <= 3
    for i in range(0, len(parts), 3):
        chunk = parts[i:i+3]
        if cur and len(cur) + len(chunk) > 3:
            asset_agents.append(cur); cur = []
        cur.extend(chunk)
if cur: asset_agents.append(cur)

plan = {
    "repo": "Kortanah/ShopFlow", "branch": "main",
    "text_agents": agents, "asset_agents": asset_agents,
    "text_files": len(text), "asset_parts": len(assets),
}
Path("/home/z/my-project/scripts/dispatch-plan.json").write_text(json.dumps(plan, indent=1))
print(f"text: {len(text)} files -> {len(agents)} agents")
print(f"assets: {len(assets)} parts -> {len(asset_agents)} agents")
for i, a in enumerate(agents):
    print(f"  T{i+1}: {len(a)} files, {sum(x['bytes'] for x in a)//1024} KB")
for i, a in enumerate(asset_agents):
    stems = sorted({x['path'].rsplit('.', 1)[0].split('/')[-1] for x in a})
    print(f"  A{i+1}: {len(a)} parts  [{', '.join(stems)}]")
