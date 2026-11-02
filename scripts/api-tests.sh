#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────────────────────
# ShopFlow API smoke test — owner scope + admin scope + security guards.
#
# Usage:
#   bash scripts/api-tests.sh [BASE_URL]
#   BASE_URL defaults to http://localhost:3000
#
# Env overrides:
#   OWNER_EMAIL / OWNER_PASS   (default owner@shopflow.demo / demo1234)
#   ADMIN_EMAIL / ADMIN_PASS   (default admin@shopflow.dev / Admin#2026-Flow)
#   RUN_AGENT=1  also sends one real message through the agent pipeline (slower)
#
# Exits 0 when every check passes, 1 otherwise.
# ─────────────────────────────────────────────────────────────────────────────
set -u

BASE="${1:-${BASE:-http://localhost:3000}}"
OWNER_EMAIL="${OWNER_EMAIL:-owner@shopflow.demo}"
OWNER_PASS="${OWNER_PASS:-demo1234}"
ADMIN_EMAIL="${ADMIN_EMAIL:-admin@shopflow.dev}"
ADMIN_PASS="${ADMIN_PASS:-Admin#2026-Flow}"

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
OWNER_JAR="$TMP/owner.txt"
ADMIN_JAR="$TMP/admin.txt"
EMPTY_JAR="$TMP/empty.txt"
BODY="$TMP/body.json"
touch "$OWNER_JAR" "$ADMIN_JAR" "$EMPTY_JAR"

GREEN='\033[32m'; RED='\033[31m'; DIM='\033[2m'; BOLD='\033[1m'; OFF='\033[0m'
PASS=0; FAIL=0; FAILED=()

say() { printf "%b\n" "$1"; }

# hit <name> <jar> <method> <path> <expected_csv> [json_body]
hit() {
  local name="$1" jar="$2" method="$3" path="$4" expect="$5" data="${6:-}"
  local args=(-s -o "$BODY" -w '%{http_code}' -X "$method" -b "$jar" -c "$jar" "$BASE$path")
  [ -n "$data" ] && args+=(-H 'content-type: application/json' -d "$data")
  local code
  code="$(curl "${args[@]}" 2>/dev/null || true)"
  local ok=0 want
  IFS=',' read -ra WANT <<< "$expect"
  for want in "${WANT[@]}"; do [ "$code" = "$want" ] && ok=1; done
  if [ "$ok" = "1" ]; then
    PASS=$((PASS+1))
    say "  ${GREEN}PASS${OFF} $name ${DIM}→ $code${OFF}"
  else
    FAIL=$((FAIL+1)); FAILED+=("$name — got $code, want $expect")
    say "  ${RED}FAIL${OFF} $name ${DIM}→ got $code, want $expect${OFF}"
  fi
}

# contains <name> <needle> — asserts the last response body contains needle
contains() {
  local name="$1" needle="$2"
  if grep -q "$needle" "$BODY" 2>/dev/null; then
    PASS=$((PASS+1))
    say "  ${GREEN}PASS${OFF} $name ${DIM}→ body contains \"$needle\"${OFF}"
  else
    FAIL=$((FAIL+1)); FAILED+=("$name — body missing \"$needle\"")
    say "  ${RED}FAIL${OFF} $name ${DIM}→ body missing \"$needle\"${OFF}"
  fi
}

# lacks <name> <needle> — asserts the last response body does NOT contain needle
lacks() {
  local name="$1" needle="$2"
  if grep -q "$needle" "$BODY" 2>/dev/null; then
    FAIL=$((FAIL+1)); FAILED+=("$name — body must not contain \"$needle\"")
    say "  ${RED}FAIL${OFF} $name ${DIM}→ body must not contain \"$needle\"${OFF}"
  else
    PASS=$((PASS+1))
    say "  ${GREEN}PASS${OFF} $name ${DIM}→ body free of \"$needle\"${OFF}"
  fi
}

say "${BOLD}ShopFlow API smoke test${OFF} ${DIM}→ $BASE${OFF}"
say ""

say "${BOLD}• Public & unauthenticated${OFF}"
hit "anonymous cannot read dashboard"  "$EMPTY_JAR" GET  "/api/dashboard" "401"
hit "public demo shop payload"         "$EMPTY_JAR" GET  "/api/public/shop/marigold-market" "200"
hit "subdomain availability check"     "$EMPTY_JAR" GET  "/api/public/subdomain?slug=marigold-market" "200"

say ""
say "${BOLD}• Owner scope ($OWNER_EMAIL)${OFF}"
hit "sign in"                "$OWNER_JAR" POST "/api/auth/login" "200" "{\"email\":\"$OWNER_EMAIL\",\"password\":\"$OWNER_PASS\"}"
hit "session (me)"           "$OWNER_JAR" GET  "/api/auth/me" "200"
contains "me returns owner email" "$OWNER_EMAIL"
hit "dashboard"              "$OWNER_JAR" GET  "/api/dashboard" "200"
hit "shop record"            "$OWNER_JAR" GET  "/api/shop" "200"
contains "shop response carries is-set flags" '"verifyTokenSet"'
lacks "shop response leaks no access token" '"waAccessToken"'
lacks "shop response leaks no bot token" '"telegramBotToken"'
lacks "shop response leaks no app secret" '"waAppSecret"'
hit "products"               "$OWNER_JAR" GET  "/api/products" "200"
hit "orders"                 "$OWNER_JAR" GET  "/api/orders" "200"
hit "conversations"          "$OWNER_JAR" GET  "/api/conversations" "200"
hit "agent profile"          "$OWNER_JAR" GET  "/api/agent-profile" "200"
hit "integrations"           "$OWNER_JAR" GET  "/api/integrations" "200"
hit "whatsapp oauth status"  "$OWNER_JAR" GET  "/api/integrations/whatsapp/oauth/status" "200"
hit "sheets"                 "$OWNER_JAR" GET  "/api/sheets" "200"
hit "flow"                   "$OWNER_JAR" GET  "/api/flow" "200"
if [ "${RUN_AGENT:-0}" = "1" ]; then
  hit "agent test-chat (real AI round-trip)" "$OWNER_JAR" POST "/api/agent/test-chat" "200" \
    '{"text":"Hello from the API smoke test — are you working?"}'
fi

say ""
say "${BOLD}• Owner guard checks — admin area must stay hidden${OFF}"
hit "admin overview hidden from owners" "$OWNER_JAR" GET "/api/admin/overview" "404"
hit "admin users hidden from owners"    "$OWNER_JAR" GET "/api/admin/users" "404"
hit "admin shops hidden from owners"    "$OWNER_JAR" GET "/api/admin/shops" "404"
hit "admin settings hidden from owners" "$OWNER_JAR" GET "/api/admin/settings" "404"

say ""
say "${BOLD}• Admin scope ($ADMIN_EMAIL)${OFF}"
hit "sign in"         "$ADMIN_JAR" POST "/api/auth/login" "200" "{\"email\":\"$ADMIN_EMAIL\",\"password\":\"$ADMIN_PASS\"}"
hit "session (me)"    "$ADMIN_JAR" GET  "/api/auth/me" "200"
contains "me returns admin email" "$ADMIN_EMAIL"
hit "admin overview"  "$ADMIN_JAR" GET  "/api/admin/overview" "200"
hit "admin users"     "$ADMIN_JAR" GET  "/api/admin/users?q=" "200"
hit "admin shops"     "$ADMIN_JAR" GET  "/api/admin/shops" "200"
hit "admin settings"  "$ADMIN_JAR" GET  "/api/admin/settings" "200"
contains "settings report vault status" '"vault"'
hit "admin events"    "$ADMIN_JAR" GET  "/api/admin/events" "200"

say ""
say "${BOLD}• Admin guard checks — owner APIs need a shop${OFF}"
hit "dashboard refuses admins (no shop)" "$ADMIN_JAR" GET "/api/dashboard" "401"
hit "shop refuses admins (no shop)"      "$ADMIN_JAR" GET "/api/shop" "401"
hit "products refuse admins (no shop)"   "$ADMIN_JAR" GET "/api/products" "401"

say ""
if [ "$FAIL" = "0" ]; then
  say "${GREEN}${BOLD}✔ $PASS/$((PASS+FAIL)) checks passed — the platform API is healthy.${OFF}"
  exit 0
else
  say "${RED}${BOLD}✘ $FAIL of $((PASS+FAIL)) checks failed:${OFF}"
  for f in "${FAILED[@]}"; do say "  ${RED}- $f${OFF}"; done
  exit 1
fi
