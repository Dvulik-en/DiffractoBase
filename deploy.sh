#!/usr/bin/env bash
set -euo pipefail

if [ ! -f .env ]; then
  echo "ERROR: .env file not found. Copy .env.example to .env and fill in secrets."
  exit 1
fi

echo "==> Building and starting DiffractoBase containers..."
docker compose up -d --build

echo "==> Waiting for backend healthcheck..."
for i in $(seq 1 20); do
  if docker compose exec -T backend curl -fsS http://localhost:8080/health >/dev/null 2>&1; then
    echo "==> DiffractoBase is healthy and running!"
    docker compose ps
    exit 0
  fi
  sleep 2
done

echo "ERROR: Backend did not become healthy in time."
docker compose logs --tail=50 backend
exit 1
