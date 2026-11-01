#!/bin/bash
# Mobile overflow checker: opens a URL and reports horizontal overflow.
# Usage: mobile-check.sh <url> [viewportW] [viewportH]
URL="${1:-http://localhost:3000/}"
W="${2:-390}"
H="${3:-844}"
agent-browser set viewport "$W" "$H" >/dev/null
agent-browser open "$URL" >/dev/null
agent-browser wait --load networkidle >/dev/null 2>&1
agent-browser eval "(() => { const vw = document.documentElement.clientWidth; const sw = Math.max(document.documentElement.scrollWidth, document.body.scrollWidth); const bad = []; if (sw > vw + 1) { document.querySelectorAll('body *').forEach(el => { const r = el.getBoundingClientRect(); const style = getComputedStyle(el); if (style.position === 'fixed') return; let p = el.parentElement, clipped = false; while (p && p !== document.body) { const ps = getComputedStyle(p); if (/(hidden|clip|auto|scroll)/.test(ps.overflowX + ps.overflow)) { clipped = true; break; } p = p.parentElement; } if (!clipped && r.right > vw + 1 && r.width > 2) bad.push(el.tagName + '.' + String(el.className).slice(0,60) + ' right=' + Math.round(r.right)); }); } return JSON.stringify({route: location.hash || location.pathname, vw, sw, over: sw - vw, offenders: bad.slice(0, 6)}); })()"
