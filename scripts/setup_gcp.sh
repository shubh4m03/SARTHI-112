#!/usr/bin/env bash
# One-time, idempotent Google Cloud setup for SARTHI-112.
# Run after: gcloud auth login && gcloud config set project <PROJECT_ID>
# Usage: PROJECT_ID=my-project bash scripts/setup_gcp.sh
set -euo pipefail

PROJECT_ID="${PROJECT_ID:-$(gcloud config get-value project 2>/dev/null)}"
REGION="${REGION:-asia-south1}"
SA_NAME="sarthi-run"
SA="${SA_NAME}@${PROJECT_ID}.iam.gserviceaccount.com"

if [[ -z "${PROJECT_ID}" ]]; then
  echo "Set PROJECT_ID or run: gcloud config set project <id>" >&2
  exit 1
fi
echo "Project: ${PROJECT_ID}  Region: ${REGION}"

gcloud services enable \
  run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com \
  aiplatform.googleapis.com firestore.googleapis.com secretmanager.googleapis.com \
  geocoding-backend.googleapis.com places-backend.googleapis.com \
  texttospeech.googleapis.com logging.googleapis.com \
  --project "${PROJECT_ID}"

# Dedicated least-privilege runtime service account (no key files are ever created).
if ! gcloud iam service-accounts describe "${SA}" --project "${PROJECT_ID}" >/dev/null 2>&1; then
  gcloud iam service-accounts create "${SA_NAME}" --display-name "SARTHI-112 Cloud Run" --project "${PROJECT_ID}"
fi
# Secret access is granted per secret below, not project-wide.
for role in roles/aiplatform.user roles/datastore.user; do
  gcloud projects add-iam-policy-binding "${PROJECT_ID}" \
    --member "serviceAccount:${SA}" --role "${role}" --condition=None --quiet >/dev/null
done

# `gcloud run deploy --source` builds with the default compute service account.
PROJECT_NUMBER="$(gcloud projects describe "${PROJECT_ID}" --format='value(projectNumber)')"
gcloud projects add-iam-policy-binding "${PROJECT_ID}" \
  --member "serviceAccount:${PROJECT_NUMBER}-compute@developer.gserviceaccount.com" \
  --role roles/run.builder --condition=None --quiet >/dev/null

# Firestore (Native) + TTL policies so short-lived data deletes itself.
if ! gcloud firestore databases describe --database="(default)" --project "${PROJECT_ID}" >/dev/null 2>&1; then
  gcloud firestore databases create --location="${REGION}" --type=firestore-native --project "${PROJECT_ID}"
fi
for coll in cards reports; do
  gcloud firestore fields ttls update expireAt --collection-group="${coll}" \
    --enable-ttl --project "${PROJECT_ID}" --async --quiet || true
done

create_secret() {  # name, value-from-stdin
  local name="$1"
  if ! gcloud secrets describe "${name}" --project "${PROJECT_ID}" >/dev/null 2>&1; then
    gcloud secrets create "${name}" --replication-policy=automatic --data-file=- --project "${PROJECT_ID}"
  else
    echo "secret ${name} exists, keeping it"
    cat >/dev/null
  fi
  gcloud secrets add-iam-policy-binding "${name}" --member "serviceAccount:${SA}" \
    --role roles/secretmanager.secretAccessor --project "${PROJECT_ID}" --quiet >/dev/null
}

openssl rand -base64 32 | tr -d '\n' | create_secret analysis-hmac-key
openssl rand -base64 18 | tr -d '\n/+=' | create_secret console-token

if ! gcloud secrets describe maps-api-key --project "${PROJECT_ID}" >/dev/null 2>&1; then
  echo "Paste a Google Maps API key restricted to Geocoding API + Places API (New)."
  echo "(Leave empty to skip; location checks then fall back to GPS-only.)"
  read -r -s MAPS_KEY
  printf '%s' "${MAPS_KEY:-unset}" | create_secret maps-api-key
else
  printf 'x' | create_secret maps-api-key
fi

echo
echo "Done. Console token (for the /console demo page):"
gcloud secrets versions access latest --secret console-token --project "${PROJECT_ID}"
echo
