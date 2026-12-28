#!/usr/bin/env bash
set -euo pipefail

# Lightweight host-side watcher for DiffractoBase ZIP updates.
# Run in background (or systemd service) in the project root directory where docker-compose.yml resides.
# Usage: chmod +x update-watcher.sh && ./update-watcher.sh

PROJECT_DIR="$(cd "$(dirname "$0")" && pwd)"
VOLUME_NAME="${DIFFRACTOBASE_VOLUME:-diffractobase_data}"
POLL_INTERVAL=5

echo "==> DiffractoBase update watcher started for $PROJECT_DIR (volume: $VOLUME_NAME)"

while true; do
  # Check if pending.json exists inside the Docker volume
  if docker compose -f "$PROJECT_DIR/docker-compose.yml" exec -T backend test -f /app/data/updates/pending.json 2>/dev/null; then
    MARKER_JSON="$(docker compose -f "$PROJECT_DIR/docker-compose.yml" exec -T backend cat /app/data/updates/pending.json)"
    SCHEDULED_ISO="$(echo "$MARKER_JSON" | python3 -c "import sys,json; print(json.load(sys.stdin).get('scheduledApplyAtUtc',''))" 2>/dev/null || true)"

    if [ -n "$SCHEDULED_ISO" ]; then
      WAIT_SEC="$(python3 -c "
from datetime import datetime, timezone
s = '$SCHEDULED_ISO'.replace('Z', '+00:00')
target = datetime.fromisoformat(s)
if target.tzinfo is None: target = target.replace(tzinfo=timezone.utc)
diff = int((target - datetime.now(timezone.utc)).total_seconds())
print(max(0, diff))
" 2>/dev/null || echo "0")"

      if [ "$WAIT_SEC" -gt 0 ]; then
        echo "==> Update scheduled in ${WAIT_SEC}s. Waiting..."
        sleep "$POLL_INTERVAL"
        continue
      fi
    fi

    echo "==> Applying pending ZIP update..."
    TMP_DIR="$(mktemp -d)"
    docker compose -f "$PROJECT_DIR/docker-compose.yml" cp backend:/app/data/updates/pending.zip "$TMP_DIR/pending.zip"
    docker compose -f "$PROJECT_DIR/docker-compose.yml" exec -T backend rm -f /app/data/updates/pending.json /app/data/updates/pending.zip

    echo "==> Extracting archive into $PROJECT_DIR ..."
    unzip -o "$TMP_DIR/pending.zip" -d "$PROJECT_DIR"
    rm -rf "$TMP_DIR"

    echo "==> Rebuilding and force-restarting containers..."
    cd "$PROJECT_DIR"
    docker compose up -d --build --force-recreate

    echo "==> Update applied successfully!"
  fi

  sleep "$POLL_INTERVAL"
done
