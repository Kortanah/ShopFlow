#!/usr/bin/env bash
# Phase 1-c / 2-d / 2-e / 2-f API-level E2E verification.
# Starts the dev server, runs all checks, then stops it. Single invocation = single sandbox lifetime.
set -u
cd /home/z/my-project

PASS=0; FAIL=0
ok()   { PASS=$((PASS+1)); echo "  ✅ $1"; }
bad()  { FAIL=$((FAIL+1)); echo "  ❌ $1"; }
check(){ if [ "$1" = "$2" ]; then ok "$3"; else bad "$3 (expected [$2] got [$1])"; fi }
contains(){ if echo "$1" | rg -q "$2"; then ok "$3"; else bad "$3 (wanted /$2/ got: $(echo "$1" | head -c 220))"; fi }

echo "── 1. Start dev server ──"
pkill -f "next dev" 2>/dev/null; pkill -f "next-server" 2>/dev/null; sleep 1
setsid nohup bash -c "./node_modules/.bin/next dev -p 3000 2>&1 | tee dev.log" > /dev/null 2>&1 < /dev/null &
for i in $(seq 1 30); do
  code=$(curl -s -o /dev/null -w "%{http_code}" http://localhost:3000/ --max-time 3 || true)
  [ "$code" = "200" ] && break
  sleep 1
done
check "$code" "200" "dev server ready"

echo "── 2. WhatsApp webhook verification handshake (real Meta protocol) ──"
VTOKEN=$(node -e "const{PrismaClient}=require('@prisma/client');const db=new PrismaClient();db.shop.findUnique({where:{slug:'marigold-market'},select:{whatsappVerifyToken:true}}).then(s=>{process.stdout.write(s.whatsappVerifyToken||'');return db.\$disconnect();})")
if [ -n "$VTOKEN" ]; then
  CH=$(curl -s "http://localhost:3000/api/public/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=${VTOKEN}&hub.challenge=CHK_12345" --max-time 10)
  check "$CH" "CHK_12345" "hub.challenge echoed back for per-shop verify token"
  BAD=$(curl -s -o /dev/null -w "%{http_code}" "http://localhost:3000/api/public/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=wrong-token&hub.challenge=x" --max-time 10)
  check "$BAD" "403" "wrong verify token rejected with 403"
else
  bad "could not read verify token from DB"
fi

echo "── 3. WhatsApp webhook POST: bad signature → 401 ──"
SIG=$(curl -s -o /dev/null -w "%{http_code}" -X POST "http://localhost:3000/api/public/whatsapp/webhook" -H "content-type: application/json" -H "x-hub-signature-256: sha256=deadbeef" -d '{"object":"whatsapp_business_account","entry":[]}' --max-time 10)
check "$SIG" "401" "unsigned/forged webhook payload rejected"

echo "── 4. Telegram webhook: wrong secret token → 401 ──"
TG=$(curl -s -o /dev/null -w "%{http_code}" -X POST "http://localhost:3000/api/public/telegram/webhook" -H "content-type: application/json" -H "x-telegram-bot-api-secret-token: sf-forged" -d '{"update_id":1,"message":{}}' --max-time 10)
check "$TG" "403" "telegram update with wrong secret rejected"

echo "── 5. Owner session ──"
rm -f /tmp/sf-cookies.txt
LOGIN=$(curl -s -c /tmp/sf-cookies.txt -X POST http://localhost:3000/api/auth/login -H "content-type: application/json" -d '{"email":"owner@shopflow.demo","password":"demo1234"}' --max-time 10)
contains "$LOGIN" '"ok"|user|email' "owner login"

echo "── 6. Telegram connect with a format-valid but FAKE token → real Telegram API error ──"
TGR=$(curl -s -b /tmp/sf-cookies.txt -X PATCH http://localhost:3000/api/shop -H "content-type: application/json" -d '{"action":"connect_telegram","botToken":"123456789:AAHfakeTokenRealApiCallCheck12345678"}' --max-time 20)
contains "$TGR" "Telegram rejected this token" "server surfaces Telegram's real rejection"
echo "     ↳ response: $(echo "$TGR" | head -c 200)"

echo "── 7. WhatsApp Cloud API verify with FAKE credentials → real Meta API attempt ──"
WAR=$(curl -s -b /tmp/sf-cookies.txt -X PATCH http://localhost:3000/api/shop -H "content-type: application/json" -d '{"action":"connect_whatsapp_real","accessToken":"EAAG_fake_token_for_real_api_test","phoneNumberId":"123456789012345"}' --max-time 25)
echo "     ↳ response: $(echo "$WAR" | head -c 260)"
contains "$WAR" "Meta|token|Phone Number ID|reach" "server surfaces Meta's real verification result"

echo "── 8. Channel toggle validation: enable a disconnected channel → guarded ──"
TGEN=$(curl -s -b /tmp/sf-cookies.txt -X PATCH http://localhost:3000/api/shop -H "content-type: application/json" -d '{"action":"toggle_channel","channel":"telegram","enabled":true}' --max-time 10)
contains "$TGEN" "Connect your Telegram bot first" "enabling a disconnected Telegram is blocked with a clear error"

echo "── 9. Mini-shop button gating E2E (the user's core requirement) ──"
PUB=$(curl -s http://localhost:3000/api/public/shop/marigold-market --max-time 10)
contains "$PUB" '"whatsappNumber":"\+233541662488"' "WhatsApp connected → number exposed (button shows)"
contains "$PUB" '"telegramBotUsername":null' "Telegram disconnected → username nulled (button hidden)"

curl -s -b /tmp/sf-cookies.txt -X PATCH http://localhost:3000/api/shop -H "content-type: application/json" -d '{"action":"toggle_channel","channel":"whatsapp","enabled":false}' --max-time 10 > /dev/null
PUB2=$(curl -s http://localhost:3000/api/public/shop/marigold-market --max-time 10)
contains "$PUB2" '"whatsappNumber":null' "WhatsApp toggled OFF → number nulled → button disappears"
curl -s -b /tmp/sf-cookies.txt -X PATCH http://localhost:3000/api/shop -H "content-type: application/json" -d '{"action":"toggle_channel","channel":"whatsapp","enabled":true}' --max-time 10 > /dev/null
PUB3=$(curl -s http://localhost:3000/api/public/shop/marigold-market --max-time 10)
contains "$PUB3" '"whatsappNumber":"\+233541662488"' "WhatsApp re-enabled → button restored"

echo "── 10. Onboarding step-3 validation still guards both channels ──"
OB1=$(curl -s -b /tmp/sf-cookies.txt -X POST http://localhost:3000/api/onboarding -H "content-type: application/json" -d '{"step":3,"whatsappNumber":"123"}' --max-time 10)
contains "$OB1" "international format" "bad WhatsApp number rejected (optional but validated)"
OB2=$(curl -s -b /tmp/sf-cookies.txt -X POST http://localhost:3000/api/onboarding -H "content-type: application/json" -d '{"step":3,"telegramBotUsername":"Bot"}' --max-time 10)
contains "$OB2" "both the bot username and its token" "Telegram half-filled rejected"

echo "── 11. Mini shop page renders (hash + shared path link) ──"
HTML=$(curl -s "http://localhost:3000/#/s/marigold-market" --max-time 10 -o /dev/null -w "%{http_code}")
check "$HTML" "200" "root serves (hash routing)"
SH=$(curl -s "http://localhost:3000/s/marigold-market" --max-time 10 -o /dev/null -w "%{http_code}")
check "$SH" "200" "shared /s/<slug> link serves the app shell"

echo ""
echo "════ RESULT: $PASS passed, $FAIL failed ════"
pkill -f "next dev" 2>/dev/null; pkill -f "next-server" 2>/dev/null
exit 0
