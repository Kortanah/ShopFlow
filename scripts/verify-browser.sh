#!/usr/bin/env bash
# Browser-level verification (single sandbox lifetime: server + browser + checks in one run).
set -u
cd /home/z/my-project
PASS=0; FAIL=0
ok()  { PASS=$((PASS+1)); echo "  ✅ $1"; }
bad() { FAIL=$((FAIL+1)); echo "  ❌ $1"; }

echo "── start server ──"
pkill -f "next dev" 2>/dev/null; pkill -f "next-server" 2>/dev/null; sleep 1
setsid nohup bash -c "./node_modules/.bin/next dev -p 3000 2>&1 | tee dev.log" > /dev/null 2>&1 < /dev/null &
for i in $(seq 1 30); do
  code=$(curl -s -o /dev/null -w "%{http_code}" http://localhost:3000/ --max-time 3 || true)
  [ "$code" = "200" ] && break
  sleep 1
done
[ "$code" = "200" ] && ok "server ready" || bad "server not ready ($code)"

echo "── A. mini shop: conditional channel buttons ──"
agent-browser open "http://localhost:3000/#/s/marigold-market" > /dev/null 2>&1
agent-browser set viewport 390 844 > /dev/null 2>&1
sleep 4
R=$(agent-browser eval "JSON.stringify({wa: document.body.textContent.includes('Order on WhatsApp'), tg: document.body.textContent.includes('Chat on Telegram'), waLink: !!document.querySelector('a[href^=\"https://wa.me\"]')})" 2>/dev/null | tr -d '\\')
echo "     $R"
echo "$R" | rg -q '"wa":true' && ok "WhatsApp button visible (connected)" || bad "WhatsApp button missing"
echo "$R" | rg -q '"waLink":true' && ok "wa.me link present" || bad "wa.me link missing"
echo "$R" | rg -q '"tg":false' && ok "Telegram button hidden (disconnected)" || bad "Telegram button should be hidden"
E1=$(agent-browser errors 2>/dev/null | head -3)
[ -z "$E1" ] && ok "0 console errors on mini shop" || bad "mini shop errors: $E1"

echo "── B. owner sign-in via demo account ──"
agent-browser open "http://localhost:3000/#/auth" > /dev/null 2>&1
sleep 3
agent-browser eval "Array.from(document.querySelectorAll('button')).find(b => b.textContent.includes('Explore the loaded demo account'))?.click(); 'clicked'" > /dev/null 2>&1
sleep 4
URL=$(agent-browser eval "location.hash" 2>/dev/null)
echo "     after login: $URL"
echo "$URL" | rg -q 'app' && ok "landed in app" || bad "login navigation failed: $URL"

echo "── C. inbox: round back button in chat panel (mobile) ──"
agent-browser open "http://localhost:3000/#/app/inbox" > /dev/null 2>&1
sleep 4
# open the first conversation
agent-browser eval "const item = document.querySelector('.grid button.rounded-2xl, [class*=ConvItem], .space-y-1 > button'); (item || Array.from(document.querySelectorAll('button')).find(b => b.querySelector('.animate-pulse') === null && b.className.includes('rounded-2xl') && b.className.includes('w-full')))?.click(); 'ok'" > /dev/null 2>&1
sleep 2
R2=$(agent-browser eval "const b = Array.from(document.querySelectorAll('button[aria-label=\"Back to conversation list\"]'))[0]; JSON.stringify({found: !!b, visible: b ? getComputedStyle(b).display !== 'none' : false, rounded: b ? b.className.includes('rounded-full') : false})" 2>/dev/null)
echo "     $R2"
echo "$R2" | tr -d '\\' | rg -q '"found":true' && ok "chat-panel back button present" || bad "chat-panel back button missing"
echo "$R2" | tr -d '\\' | rg -q '"rounded":true' && ok "back button uses standard round style" || bad "back button style not updated"
E2=$(agent-browser errors 2>/dev/null | head -3)
[ -z "$E2" ] && ok "0 console errors in inbox" || bad "inbox errors: $E2"

echo "── D. integrations page renders with wizard entry ──"
agent-browser open "http://localhost:3000/#/app/integrations" > /dev/null 2>&1
sleep 4
R3=$(agent-browser eval "JSON.stringify({waCard: document.body.textContent.includes('WhatsApp Business'), tgCard: document.body.textContent.includes('Telegram bot'), connect: document.body.textContent.includes('Upgrade to the real Meta connection') || document.body.textContent.includes('Connect WhatsApp (guided setup)')})" 2>/dev/null | tr -d '\\')
echo "     $R3"
echo "$R3" | rg -q '"connect":true' && ok "guided WhatsApp connect entry visible" || bad "guided connect entry missing"
E3=$(agent-browser errors 2>/dev/null | head -3)
[ -z "$E3" ] && ok "0 console errors in integrations" || bad "integrations errors: $E3"

echo "── E. docs updated text renders ──"
agent-browser open "http://localhost:3000/#/docs" > /dev/null 2>&1
sleep 3
R4=$(agent-browser eval "JSON.stringify({optional: document.body.textContent.includes('Both channels are optional'), oldRequired: document.body.textContent.includes('(required)')})" 2>/dev/null | tr -d '\\')
echo "     $R4"
echo "$R4" | rg -q '"optional":true' && ok "docs say channels are optional" || bad "docs text not updated"
echo "$R4" | rg -q '"oldRequired":false' && ok "stale '(required)' text gone" || bad "stale required text still present"
E4=$(agent-browser errors 2>/dev/null | head -3)
[ -z "$E4" ] && ok "0 console errors in docs" || bad "docs errors: $E4"

agent-browser close > /dev/null 2>&1
echo ""
echo "════ BROWSER RESULT: $PASS passed, $FAIL failed ════"
pkill -f "next dev" 2>/dev/null; pkill -f "next-server" 2>/dev/null
exit 0
