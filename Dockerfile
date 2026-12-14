# Portable image: runs unchanged on Railway, Render, Fly.io or Cloud Run.
# The platform sets $PORT; the app listens on ${PORT:-8080}.

# Stage 1: build the React app.
FROM node:25-alpine AS web
WORKDIR /web
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY frontend/ ./
# First aid is curated in one place; the frontend imports it from ../../../backend/app/data.
COPY backend/app/data/firstaid.json /backend/app/data/firstaid.json
RUN npm run build

# Stage 2: FastAPI runtime with ffmpeg for audio transcoding.
FROM python:3.12-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PIP_DISABLE_PIP_VERSION_CHECK=1
RUN apt-get update \
 && apt-get install -y --no-install-recommends ffmpeg \
 && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY backend/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY backend/app ./app
COPY --from=web /web/dist ./static
COPY scripts/docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh
# The app user (uid 10001) owns /app and /data. The strip of \r guards against a CRLF checkout.
RUN groupadd --gid 10001 sarthi \
 && useradd --create-home --uid 10001 --gid 10001 sarthi \
 && mkdir -p /data \
 && chown -R 10001:10001 /app /data \
 && sed -i 's/\r$//' /usr/local/bin/docker-entrypoint.sh \
 && chmod 0755 /usr/local/bin/docker-entrypoint.sh
ENV HOME=/home/sarthi DB_PATH=/data/sarthi.db REPO_BACKEND=sqlite
# No USER line on purpose: platforms mount volumes root-owned at /data, so the entrypoint starts
# as root only to create and chown the database directory, then drops to uid 10001 before
# uvicorn starts. Started as a non-root user (for example --user 10001), it runs uvicorn directly.
EXPOSE 8080
ENTRYPOINT ["/usr/local/bin/docker-entrypoint.sh"]
