#!/bin/bash
# Batch mobile overflow scan for ShopFlow routes.
# Usage: mobile-scan.sh "url1|label1" "url2|label2" ...
check_one() {
  local url="$1" label="$2"
  agent-browser open "$url" >/dev/null 2>&1
  agent-browser wait --load networkidle >/dev/null 2>&1
  sleep 0.6
  local res
  res=$(agent-browser eval "(() => { const vw = document.documentElement.clientWidth; const sw = Math.max(document.documentElement.scrollWidth, document.body.scrollWidth); const bad = []; if (sw > vw + 1) { document.querySelectorAll('body *').forEach(el => { const r = el.getBoundingClientRect(); const style = getComputedStyle(el); if (style.position === 'fixed') return; let p = el.parentElement, clipped = false; while (p && p !== document.body) { const ps = getComputedStyle(p); if (/(hidden|clip|auto|scroll)/.test(ps.overflowX + ps.overflow)) { clipped = true; break; } p = p.parentElement; } if (!clipped && r.right > vw + 1 && r.width > 2) bad.push(el.tagName + '.' + String(el.className).slice(0,70) + ' right=' + Math.round(r.right)); }); } return JSON.stringify({label: '$label', route: location.hash || location.pathname, vw, sw, over: sw - vw, offenders: bad.slice(0, 6)}); })()" 2>/dev/null)
  echo "$res"
}

agent-browser set viewport 390 844 >/dev/null 2>&1
for entry in "$@"; do
  url="${entry%%|*}"
  label="${entry#*|}"
  check_one "$url" "$label"
done
