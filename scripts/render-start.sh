#!/bin/sh
# Hosted demo on Render (render-demo design D1): one container runs the API and the backoffice.
# Run as `sh /app/scripts/render-start.sh` (render.yaml). POSIX sh: the image is node:22-alpine.
# The API listens on API_PORT (4000) inside the container; only $PORT is routed to the internet.
set -eu

: "${PORT:=10000}"
: "${API_PORT:=4000}"

cd /app/apps/api
node dist/database/cli.js run
node dist/database/cli.js seed

node dist/main.js &
api=$!

# Wait up to 60 s for the API before starting the UI, which calls it on 127.0.0.1.
i=0
until wget -qO- "http://127.0.0.1:${API_PORT}/health" >/dev/null 2>&1; do
  i=$((i + 1))
  if [ "$i" -ge 60 ] || ! kill -0 "$api" 2>/dev/null; then
    echo "render-start: the API did not become healthy" >&2
    kill "$api" 2>/dev/null || true
    exit 1
  fi
  sleep 1
done

cd /app/apps/backoffice
node_modules/.bin/next start -p "$PORT" -H 0.0.0.0 &
web=$!

stop() { kill "$api" "$web" 2>/dev/null || true; }
trap 'stop; exit 0' TERM INT

# If either process exits, stop the other and exit non-zero so Render restarts the instance.
while kill -0 "$api" 2>/dev/null && kill -0 "$web" 2>/dev/null; do
  sleep 2
done
echo "render-start: a process exited; stopping the instance" >&2
stop
exit 1
