#!/usr/bin/env bash
# One-time, idempotent Google Cloud setup for SARTHI-112 (lean: default compute service account).
# Run after: gcloud auth login && gcloud config set project <PROJECT_ID>
# Usage: bash scripts/setup_gcp.sh   (prompts once for the Gemini API key)
set -euo pipefail

PROJECT_ID="${PROJECT_ID:-$(gcloud config get-value project 2>/dev/null)}"
REGION="${REGION:-asia-south1}"
[[ -n "${PROJECT_ID}" ]] || { echo "Set PROJECT_ID or run: gcloud config set project <id>" >&2; exit 1; }
PROJECT_NUMBER="$(gcloud projects describe "${PROJECT_ID}" --format='value(projectNumber)')"
SA="${PROJECT_NUMBER}-compute@developer.gserviceaccount.com"  # Cloud Run's default runtime SA
echo "Project: ${PROJECT_ID}  Region: ${REGION}  Runtime SA: ${SA}"

gcloud services enable run.googleapis.com cloudbuild.googleapis.com \
  artifactregistry.googleapis.com firestore.googleapis.com secretmanager.googleapis.com \
  --project "${PROJECT_ID}"

# Firestore (Native) + TTL policies so shared cards delete themselves.
if ! gcloud firestore databases describe --database="(default)" --project "${PROJECT_ID}" >/dev/null 2>&1; then
  gcloud firestore databases create --location="${REGION}" --type=firestore-native --project "${PROJECT_ID}"
fi
for coll in cards reports; do
  gcloud firestore fields ttls update expireAt --collection-group="${coll}" \
    --enable-ttl --project "${PROJECT_ID}" --async --quiet || true
done

# Runtime SA: Firestore read/write; build: `gcloud run deploy --source` builds with the same SA.
for role in roles/datastore.user roles/run.builder; do
  gcloud projects add-iam-policy-binding "${PROJECT_ID}" --member "serviceAccount:${SA}" \
    --role "${role}" --condition=None --quiet >/dev/null
done

create_secret() {  # name; value on stdin. Access is granted per secret, never project-wide.
  local name="$1"
  if gcloud secrets describe "${name}" --project "${PROJECT_ID}" >/dev/null 2>&1; then
    echo "secret ${name} exists, keeping it"
    cat >/dev/null
  else
    gcloud secrets create "${name}" --replication-policy=automatic --data-file=- --project "${PROJECT_ID}"
  fi
  gcloud secrets add-iam-policy-binding "${name}" --member "serviceAccount:${SA}" \
    --role roles/secretmanager.secretAccessor --project "${PROJECT_ID}" --quiet >/dev/null
}

if ! gcloud secrets describe gemini-api-key --project "${PROJECT_ID}" >/dev/null 2>&1; then
  echo "Paste your Gemini API key (https://aistudio.google.com/apikey), then Enter:"
  read -r -s GEMINI_KEY
  [[ -n "${GEMINI_KEY}" ]] || { echo "A Gemini API key is required." >&2; exit 1; }
  printf '%s' "${GEMINI_KEY}" | create_secret gemini-api-key
else
  printf 'x' | create_secret gemini-api-key
fi
openssl rand -base64 32 | tr -d '\n' | create_secret card-hmac-key
openssl rand -base64 18 | tr -d '\n/+=' | create_secret console-admin-token

echo
echo "Done. Console token for the /console demo page:"
gcloud secrets versions access latest --secret console-admin-token --project "${PROJECT_ID}"
echo
