#!/usr/bin/env bash
# Build from source with Cloud Build and deploy to Cloud Run, then smoke-test a real Gemini call.
# Usage: bash scripts/deploy.sh
set -euo pipefail

PROJECT_ID="${PROJECT_ID:-$(gcloud config get-value project 2>/dev/null)}"
REGION="${REGION:-asia-south1}"
GEMINI_MODEL="${GEMINI_MODEL:-gemini-2.5-flash}"
[[ -n "${PROJECT_ID}" ]] || { echo "Set PROJECT_ID or run: gcloud config set project <id>" >&2; exit 1; }

gcloud run deploy sarthi-112 --source . --region "${REGION}" --project "${PROJECT_ID}" \
  --set-secrets GEMINI_API_KEY=gemini-api-key:latest,ANALYSIS_HMAC_KEY=card-hmac-key:latest,CONSOLE_TOKEN=console-admin-token:latest \
  --set-env-vars "GOOGLE_CLOUD_PROJECT=${PROJECT_ID},GEMINI_MODEL=${GEMINI_MODEL},REPO_BACKEND=firestore" \
  --allow-unauthenticated --min-instances 0 --max-instances 5 --concurrency 40 \
  --cpu 1 --memory 1Gi --timeout 60 --quiet

URL="$(gcloud run services describe sarthi-112 --region "${REGION}" --project "${PROJECT_ID}" --format 'value(status.url)')"
echo "Service URL: ${URL}"
curl -fsS "${URL}/api/health" && echo

# Smoke test: a real Gemini extraction through the deployed service.
# CANNOT_CHECK means Gemini failed (fail-closed): check the key and model in Cloud Logging.
VERDICT="$(curl -fsS -X POST "${URL}/api/check" -H 'content-type: application/json' \
  -d '{"text":"Sutlej ka paani badh raha hai, Ludhiana mein flood aa gaya, ghar khali karo"}' \
  | grep -o "\"verdict\":\"[A-Z_]*\"" | head -1 | cut -d\" -f4)"
echo "Gemini smoke test verdict: ${VERDICT}"
[[ -n "${VERDICT}" && "${VERDICT}" != "CANNOT_CHECK" ]] || { echo "Gemini smoke test FAILED (fail-closed). Check the key in Cloud Logging." >&2; exit 1; }
