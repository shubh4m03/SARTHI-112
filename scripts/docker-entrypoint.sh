#!/bin/sh
# Container entrypoint for SARTHI-112.
#
# Platforms (Railway, Render, Fly) mount persistent volumes owned by root, so the app user
# could not write the SQLite file. Started as root, this script creates the database directory,
# hands it to uid 10001, then drops privileges for good before uvicorn starts.
# Started as any other user, it runs uvicorn directly (the app falls back to /tmp if it
# cannot write DB_PATH). It never prints environment values.
set -eu

APP_UID=10001
APP_GID=10001
DB_FILE="${DB_PATH:-/data/sarthi.db}"

if [ "$#" -eq 0 ]; then
  # One worker: per-IP rate limits and the 10-minute AI cache live in process memory, and a
  # single SQLite writer avoids lock contention on the smallest instance.
  # No access log: its request paths would contain share-card ids. The app writes its own
  # request log (route name, status and latency only).
  set -- uvicorn app.main:app --host 0.0.0.0 --port "${PORT:-8080}" --workers 1 \
    --proxy-headers '--forwarded-allow-ips=*' --no-access-log
fi

if [ "$(id -u)" = "0" ]; then
  db_dir="$(dirname "$DB_FILE")"
  mkdir -p "$db_dir"
  case "$db_dir" in
    /tmp | /var/tmp) ;; # shared scratch space: already writable, leave its owner alone
    *) chown "$APP_UID:$APP_GID" "$db_dir" ;;
  esac
  for f in "$DB_FILE" "$DB_FILE-wal" "$DB_FILE-shm" "$DB_FILE-journal"; do
    if [ -e "$f" ]; then
      chown "$APP_UID:$APP_GID" "$f"
    fi
  done
  if command -v setpriv >/dev/null 2>&1; then
    exec setpriv --reuid="$APP_UID" --regid="$APP_GID" --clear-groups -- "$@"
  fi
  # Fallback if util-linux's setpriv is ever missing from the base image.
  exec python -c 'import os, sys
os.setgroups([])
os.setgid(int(sys.argv[2]))
os.setuid(int(sys.argv[1]))
os.execvp(sys.argv[3], sys.argv[3:])' "$APP_UID" "$APP_GID" "$@"
fi

exec "$@"
