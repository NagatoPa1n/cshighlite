#!/usr/bin/env bash
# Rebuild and restart after new code was copied to the server:  bash update.sh
set -euo pipefail
cd "$(dirname "$0")"
docker compose up -d --build
docker image prune -f
docker compose ps
