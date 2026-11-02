#!/usr/bin/env bash
# Phase V-b: API-level verification of the subdomain rule + country/currency validation.
# Uses a throwaway shop so demo data stays untouched.
set -uo pipefail
BASE="http://localhost:3000"
J1=/tmp/owner.jar; J2=/tmp/admin.jar; J3=/tmp/scratch.jar
rm -f "$J1" "$J2" "$J3"
# unique per run so re-runs never collide with a previous scratch user/shop
RUNID=$(date +%s)
SEMAIL="scratch-${RUNID}@shopflow.demo"
SLUG1="scratch-${RUNID}-a"
SLUG2="scratch-${RUNID}-b"
PASS=0; FAIL=0
ok()  { PASS=$((PASS+1)); echo "  PASS: $1"; }
bad() { FAIL=$((FAIL+1)); echo "  FAIL: $1"; }
check() { # $1 desc, $2 expected, $3 actual
  if [ "$2" = "$3" ]; then ok "$1"; else bad "$1 (expected $2, got $3)"; fi
}

echo "== 1. Owner login =="
CODE=$(curl -s -o /dev/null -w "%{http_code}" -c "$J1" -X POST "$BASE/api/auth/login" -H "Content-Type: application/json" -d '{"email":"owner@shopflow.demo","password":"demo1234"}')
check "owner login" 200 "$CODE"

echo "== 2. Owner cannot change subdomain =="
CODE=$(curl -s -o /tmp/r1.json -w "%{http_code}" -b "$J1" -X PATCH "$BASE/api/shop" -H "Content-Type: application/json" -d '{"action":"change_slug","slug":"owner-was-here"}')
check "owner change_slug action -> 403" 403 "$CODE"

# raw slug key in body must be ignored (not in the PATCH whitelist) — shop keeps its slug.
# Request carries ONLY the slug key: if it were ever wrongly honoured, the readback below fails.
curl -s -b "$J1" -X PATCH "$BASE/api/shop" -H "Content-Type: application/json" -d '{"slug":"owner-was-here"}' -o /tmp/r2.json
SLUG=$(curl -s -b "$J1" "$BASE/api/auth/me" | python3 -c "import sys,json;print(json.load(sys.stdin)['shop']['slug'])")
check "owner raw slug key ignored (slug unchanged)" "marigold-market" "$SLUG"

echo "== 3. Currency/country validation on /api/shop PATCH =="
CODE=$(curl -s -o /tmp/r3.json -w "%{http_code}" -b "$J1" -X PATCH "$BASE/api/shop" -H "Content-Type: application/json" -d '{"currency":"XXX"}')
check "invalid currency rejected" 400 "$CODE"
CODE=$(curl -s -o /tmp/r4.json -w "%{http_code}" -b "$J1" -X PATCH "$BASE/api/shop" -H "Content-Type: application/json" -d '{"country":"ZZ"}')
check "invalid country rejected" 400 "$CODE"
CODE=$(curl -s -o /tmp/r5.json -w "%{http_code}" -b "$J1" -X PATCH "$BASE/api/shop" -H "Content-Type: application/json" -d '{"currency":"GHS"}')
check "valid currency accepted" 200 "$CODE"
CUR=$(curl -s -b "$J1" "$BASE/api/auth/me" | python3 -c "import sys,json;print(json.load(sys.stdin)['shop']['currency'])")
check "currency now GHS" "GHS" "$CUR"
curl -s -b "$J1" -X PATCH "$BASE/api/shop" -H "Content-Type: application/json" -d '{"currency":"USD"}' -o /dev/null
CUR=$(curl -s -b "$J1" "$BASE/api/auth/me" | python3 -c "import sys,json;print(json.load(sys.stdin)['shop']['currency'])")
check "currency reverted to USD" "USD" "$CUR"

echo "== 4. Scratch shop via onboarding (country GH -> currency auto) =="
CODE=$(curl -s -o /dev/null -w "%{http_code}" -c "$J3" -X POST "$BASE/api/auth/signup" -H "Content-Type: application/json" -d "{\"email\":\"$SEMAIL\",\"password\":\"demo1234\",\"name\":\"Scratch\"}")
check "scratch signup" 200 "$CODE"
CODE=$(curl -s -o /tmp/r6.json -w "%{http_code}" -b "$J3" -X POST "$BASE/api/onboarding" -H "Content-Type: application/json" \
  -d "{\"step\":1,\"subdomain\":\"$SLUG1\",\"business\":{\"name\":\"Scratch AA\"},\"country\":\"GH\"}")
check "onboarding step1 with country GH" 200 "$CODE"
CUR=$(python3 -c "import json;d=json.load(open('/home/z/my-project/db/custom.db'))" 2>/dev/null; echo skip)
SHOPID=$(curl -s -b "$J3" "$BASE/api/shop" | python3 -c "import sys,json;d=json.load(sys.stdin)['shop'];print(d['id']);import sys as s;s.stderr.write('currency='+d['currency']+' country='+str(d['country'])+'\n')")
# NOTE: auto-suggest lives in the UI (currencyForCountry) — API default stays USD when currency omitted.
CUR2=$(curl -s -b "$J3" "$BASE/api/shop" | python3 -c "import sys,json;print(json.load(sys.stdin)['shop']['currency'])")
check "API default USD when currency omitted (UI suggests GHS)" "USD" "$CUR2"

echo "== 5. Owner (even of the scratch shop) cannot use the admin rename endpoint =="
CODE=$(curl -s -o /dev/null -w "%{http_code}" -b "$J3" -X PATCH "$BASE/api/admin/shops/$SHOPID" -H "Content-Type: application/json" -d "{\"slug\":\"$SLUG1\"}")
check "owner -> admin endpoint is 404 (hidden from non-admins)" 404 "$CODE"

echo "== 6. Admin login + rename + clash checks =="
CODE=$(curl -s -o /dev/null -w "%{http_code}" -c "$J2" -X POST "$BASE/api/auth/login" -H "Content-Type: application/json" -d '{"email":"admin@shopflow.dev","password":"Admin#2026-Flow"}')
check "admin login" 200 "$CODE"
CODE=$(curl -s -o /tmp/r7.json -w "%{http_code}" -b "$J2" -X PATCH "$BASE/api/admin/shops/$SHOPID" -H "Content-Type: application/json" -d "{\"slug\":\"$SLUG1\"}")
check "admin rename to same slug -> 400 nothing-to-update (UI blocks it)" 400 "$CODE"
CODE=$(curl -s -o /tmp/r8.json -w "%{http_code}" -b "$J2" -X PATCH "$BASE/api/admin/shops/$SHOPID" -H "Content-Type: application/json" -d '{"slug":"marigold-market"}')
check "admin rename to taken slug -> 409" 409 "$CODE"
CODE=$(curl -s -o /tmp/r9.json -w "%{http_code}" -b "$J2" -X PATCH "$BASE/api/admin/shops/$SHOPID" -H "Content-Type: application/json" -d '{"slug":"ab"}')
check "admin rename to too-short slug -> 409" 409 "$CODE"
CODE=$(curl -s -o /tmp/r10.json -w "%{http_code}" -b "$J2" -X PATCH "$BASE/api/admin/shops/$SHOPID" -H "Content-Type: application/json" -d "{\"slug\":\"$SLUG2\"}")
check "admin rename to free slug -> 200" 200 "$CODE"
NEW=$(curl -s -b "$J3" "$BASE/api/shop" | python3 -c "import sys,json;print(json.load(sys.stdin)['shop']['slug'])")
check "scratch shop slug really changed" "$SLUG2" "$NEW"

echo "== 7. Subdomain availability endpoint =="
AV=$(curl -s "$BASE/api/public/subdomain?slug=marigold-market" | python3 -c "import sys,json;print(json.load(sys.stdin)['available'])")
check "marigold-market taken" "False" "$AV"
AV=$(curl -s "$BASE/api/public/subdomain?slug=free-name-xyz" | python3 -c "import sys,json;print(json.load(sys.stdin)['available'])")
check "free-name-xyz free" "True" "$AV"

echo "== 8. Cleanup scratch shop + user =="
CODE=$(curl -s -o /dev/null -w "%{http_code}" -b "$J2" -X DELETE "$BASE/api/admin/shops/$SHOPID")
check "admin deletes scratch shop" 200 "$CODE"
UID2=$(curl -s -b "$J2" "$BASE/api/admin/users" | python3 -c "
import sys,json
try:
    users=json.load(sys.stdin).get('users',[])
    print(next((u['id'] for u in users if u['email']=='$SEMAIL'),''))
except Exception: print('')")
if [ -n "$UID2" ]; then
  CODE=$(curl -s -o /dev/null -w "%{http_code}" -b "$J2" -X DELETE "$BASE/api/admin/users/$UID2")
  check "admin deletes scratch user" 200 "$CODE"
fi

echo ""
echo "RESULT: $PASS passed, $FAIL failed"
exit $FAIL
