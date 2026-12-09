#!/usr/bin/env bash
# Build from source with Cloud Build and deploy to Cloud Run.
# Usage: PROJECT_ID=my-project bash scripts/deploy.sh
set -euo pipefail

PROJECT_ID="${PROJECT_ID:-$(gcloud config get-value project 2>/dev/null)}"
REGION="${REGION:-asia-south1}"
GEMINI_MODEL="${GEMINI_MODEL:-gemini-2.5-flash}"
[[ -n "${PROJECT_ID}" ]] || { echo "Set PROJECT_ID or run: gcloud config set project <id>" >&2; exit 1; }

gcloud run deploy sarthi-112 --source . --region "${REGION}" --project "${PROJECT_ID}" \
  --service-account "sarthi-run@${PROJECT_ID}.iam.gserviceaccount.com" \
  --set-secrets MAPS_API_KEY=maps-api-key:latest,ANALYSIS_HMAC_KEY=analysis-hmac-key:latest,CONSOLE_TOKEN=console-token:latest \
  --set-env-vars "GOOGLE_CLOUD_PROJECT=${PROJECT_ID},GOOGLE_CLOUD_LOCATION=global,GEMINI_MODEL=${GEMINI_MODEL},REPO_BACKEND=firestore" \
  --allow-unauthenticated --min-instances 0 --max-instances 5 --concurrency 40 \
  --cpu 1 --memory 1Gi --timeout 60 --quiet

URL="$(gcloud run services describe sarthi-112 --region "${REGION}" --project "${PROJECT_ID}" --format 'value(status.url)')"
echo "Service URL: ${URL}"
curl -fsS "${URL}/api/health" && echo
