#!/usr/bin/env bash
# Post-deploy smoke test for SARTHI-112. Uses only curl, grep and sed, so it runs in
# Git Bash on Windows as well as on Linux and macOS.
#
# Usage: bash scripts/smoke_test.sh https://<your-domain>
#
# Prints one PASS / WARN / FAIL line per check and exits non-zero if any check FAILs.
# It makes two Gemini-backed requests at most: one sample check (served from a recorded
# fixture when DEMO_FIXTURES=1 or the daily cap is nearly used) and one live check.
# The test text is SIMULATED and contains no personal information.
set -uo pipefail

BASE_URL="${1:-}"
if [[ -z "${BASE_URL}" ]]; then
  echo "Usage: bash scripts/smoke_test.sh https://<your-domain>" >&2
  exit 2
fi
BASE_URL="${BASE_URL%/}"

TMP="$(mktemp -d)"
trap 'rm -rf "${TMP}"' EXIT

FAILS=0
WARNS=0
pass() { echo "PASS  $*"; }
warn() { echo "WARN  $*"; WARNS=$((WARNS + 1)); }
fail() { echo "FAIL  $*"; FAILS=$((FAILS + 1)); }

# fetch NAME METHOD PATH [curl args...]: body -> $TMP/NAME.body, headers -> $TMP/NAME.head.
# Prints "<status> <seconds> <bytes>".
fetch() {
  local name="$1" method="$2" path="$3"
  shift 3
  : >"${TMP}/${name}.body"
  : >"${TMP}/${name}.head"
  curl -sS --max-time 60 -X "${method}" -o "${TMP}/${name}.body" -D "${TMP}/${name}.head" \
    -w '%{http_code} %{time_total} %{size_download}' "$@" "${BASE_URL}${path}" 2>"${TMP}/${name}.err" \
    || echo "000 0 0"
}

# json_str FILE KEY: first "KEY":"value" string in a compact JSON file.
json_str() { grep -o "\"$2\":\"[^\"]*\"" "$1" | head -1 | sed 's/.*:"\(.*\)"/\1/'; }

# ai_str FILE KEY: a string field of the card's "ai" metadata object (empty if null or absent).
ai_str() { grep -o '"ai":{[^}]*}' "$1" | head -1 | grep -o "\"$2\":\"[^\"]*\"" | sed 's/.*:"\(.*\)"/\1/'; }

# to_ms SECONDS: curl's time_total (for example 0.083512) as whole milliseconds.
to_ms() { echo "$1" | sed 's/\.\([0-9][0-9][0-9]\).*/\1/; s/^0*//; s/^$/0/'; }

# header FILE NAME: value of a response header (case-insensitive), CR stripped.
header() { grep -i "^$2:" "$1" | head -1 | sed 's/^[^:]*:[[:space:]]*//' | tr -d '\r'; }

echo "SARTHI-112 smoke test against ${BASE_URL}"
echo

# 1. Liveness (the platform health check path).
read -r code _ _ <<<"$(fetch health GET /api/healthz)"
if [[ "${code}" == "200" ]] && grep -q '"status":"ok"' "${TMP}/health.body"; then
  pass "GET /api/healthz -> 200 ok"
else
  fail "GET /api/healthz -> ${code} (expected 200 with status ok)"
fi

# 2. App shell and security headers.
read -r code _ _ <<<"$(fetch root GET /)"
if [[ "${code}" == "200" ]]; then pass "GET / -> 200"; else fail "GET / -> ${code}"; fi
csp="$(header "${TMP}/root.head" content-security-policy)"
if [[ "${csp}" == *"worker-src 'self'"* && "${csp}" == *"script-src 'self'"* ]]; then
  pass "CSP present with script-src 'self' and worker-src 'self'"
else
  fail "CSP missing or incomplete on / (got: ${csp:-none})"
fi
hsts="$(header "${TMP}/root.head" strict-transport-security)"
if [[ "${hsts}" == *"max-age="* ]]; then pass "HSTS: ${hsts}"; else fail "HSTS header missing on /"; fi
nosniff="$(header "${TMP}/root.head" x-content-type-options)"
if [[ "${nosniff}" == "nosniff" ]]; then pass "X-Content-Type-Options: nosniff"; else fail "X-Content-Type-Options: nosniff missing on /"; fi

# 2b. Content without JavaScript: the raw HTML of / and /offline must be usable on its own.
if grep -q "Information goes stale" "${TMP}/root.body" && grep -q 'href="tel:112"' "${TMP}/root.body"; then
  pass "Raw HTML of / has the headline and a tel:112 link"
else
  fail "Raw HTML of / lacks the headline or the tel:112 link (blank without JavaScript)"
fi
read -r code _ _ <<<"$(fetch offline GET /offline)"
if [[ "${code}" == "200" ]] && grep -q "Offline help" "${TMP}/offline.body"   && grep -q 'href="tel:112"' "${TMP}/offline.body" && grep -q 'href="tel:108"' "${TMP}/offline.body"; then
  pass "GET /offline -> 200 static page with Call 112 and the numbers list"
else
  fail "GET /offline -> ${code} without the static offline content"
fi
for path in /robots.txt /sitemap.xml /og.png; do
  read -r code _ _ <<<"$(fetch seo GET "${path}")"
  if [[ "${code}" == "200" ]]; then pass "GET ${path} -> 200"; else fail "GET ${path} -> ${code}"; fi
done

# 3. PWA files.
for path in /manifest.webmanifest /sw.js; do
  read -r code _ _ <<<"$(fetch pwa GET "${path}")"
  if [[ "${code}" == "200" ]]; then pass "GET ${path} -> 200"; else fail "GET ${path} -> ${code}"; fi
done

# 4. Sample check: canonical server-side text, fixture or live Gemini. Must match the active
#    (demo sample) Ludhiana flood alert.
SAMPLE_TEXT='Sutlej ka paani badh raha hai, Ludhiana mein flood aa gaya, turant ghar khali karo! Sabko forward karo'
read -r code secs _ <<<"$(fetch sample POST /api/check -H 'content-type: application/json' \
  --data "{\"text\":\"${SAMPLE_TEXT}\",\"sample_id\":\"check-flood\"}")"
verdict="$(json_str "${TMP}/sample.body" verdict)"
source_="$(ai_str "${TMP}/sample.body" source)"
CARD_ID="$(grep -o '"card":{"id":"[^"]*"' "${TMP}/sample.body" | head -1 | sed 's/.*"id":"\(.*\)"/\1/')"
if [[ "${code}" == "200" && "${verdict}" == "OFFICIAL_ACTIVE" && -n "${CARD_ID}" ]]; then
  pass "POST /api/check sample check-flood -> OFFICIAL_ACTIVE (ai.source=${source_:-n/a}, $(to_ms "${secs}") ms)"
else
  fail "POST /api/check sample check-flood -> HTTP ${code}, verdict ${verdict:-none}, card id ${CARD_ID:-none}"
fi

# 5. Shared card: 200 with ETag, then 304 with an empty body, and Call 112 is tel:112.
if [[ -n "${CARD_ID}" ]]; then
  read -r code _ _ <<<"$(fetch card GET "/api/cards/${CARD_ID}")"
  etag="$(header "${TMP}/card.head" etag)"
  if [[ "${code}" == "200" && -n "${etag}" ]]; then
    pass "GET /api/cards/<id> -> 200 with ETag"
  else
    fail "GET /api/cards/<id> -> ${code}, ETag ${etag:-missing}"
  fi
  total="$(grep -o '"call_112":"[^"]*"' "${TMP}/card.body" | grep -c .)"
  other="$(grep -o '"call_112":"[^"]*"' "${TMP}/card.body" | grep -vc '"tel:112"$')"
  if [[ "${total}" -ge 1 && "${other}" -eq 0 ]]; then
    pass "card call_112 == tel:112 (${total} occurrences)"
  else
    fail "card call_112 is not always tel:112 (${total} found, ${other} different)"
  fi
  if [[ -n "${etag}" ]]; then
    read -r code _ bytes <<<"$(fetch card304 GET "/api/cards/${CARD_ID}" -H "If-None-Match: ${etag}")"
    if [[ "${code}" == "304" && "${bytes}" == "0" ]]; then
      pass "GET /api/cards/<id> with If-None-Match -> 304, empty body"
    else
      fail "GET /api/cards/<id> with If-None-Match -> ${code}, ${bytes} bytes (expected 304, 0)"
    fi
  fi
else
  fail "shared card checks skipped: no card id from the sample check"
fi

# 6. Live Gemini check on a short user text (no sample_id). A busy AI (quota, 429 or the
#    daily cap) or an unavailable one (for example a wrong key) fails closed by design:
#    CANNOT_CHECK with Call 112 present is a WARN, not a FAIL. A missing Call 112 is a FAIL.
LIVE_TEXT='SIMULATED test: heavy rain in Phagwara, water in the underpass near LPU'
read -r code secs _ <<<"$(fetch live POST /api/check -H 'content-type: application/json' \
  --data "{\"text\":\"${LIVE_TEXT}\"}")"
verdict="$(json_str "${TMP}/live.body" verdict)"
model="$(ai_str "${TMP}/live.body" model)"
source_="$(ai_str "${TMP}/live.body" source)"
ms="$(to_ms "${secs}")"
live_112="$(grep -o '"call_112":"[^"]*"' "${TMP}/live.body" | head -1)"
if [[ "${code}" != "200" ]]; then
  fail "live POST /api/check -> HTTP ${code}"
elif [[ "${live_112}" != '"call_112":"tel:112"' ]]; then
  fail "live check -> call_112 is not tel:112 (got: ${live_112:-none})"
elif [[ "${verdict}" == "CANNOT_CHECK" ]]; then
  if grep -o '"ai":{[^}]*}' "${TMP}/live.body" | grep -q '"busy":true'; then
    warn "live check -> CANNOT_CHECK, AI busy (quota or daily cap), call_112 tel:112, ${ms} ms. Fail-closed as designed."
  else
    warn "live check -> CANNOT_CHECK, AI unavailable (ai.source=${source_:-n/a}), call_112 tel:112, ${ms} ms. Fail-closed; on a real deploy check GEMINI_API_KEY and the model names."
  fi
elif [[ -n "${verdict}" ]]; then
  pass "live check -> ${verdict}, ai.model=${model:-null}, ai.source=${source_:-n/a}, ${ms} ms"
else
  fail "live check -> no verdict in the response"
fi

echo
echo "Summary: ${FAILS} failed, ${WARNS} warnings."
if [[ "${FAILS}" -gt 0 ]]; then exit 1; fi
exit 0
