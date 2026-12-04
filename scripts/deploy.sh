#!/usr/bin/env bash
# Update Muse on the VPS: pull code, rebuild the image, migrate, restart.
set -euo pipefail
cd "$(dirname "$0")/.."

COMPOSE="docker compose -f docker-compose.prod.yml"

git pull --ff-only
$COMPOSE build migrate
$COMPOSE run --rm migrate
$COMPOSE up -d --remove-orphans web worker caddy postgres
$COMPOSE ps
