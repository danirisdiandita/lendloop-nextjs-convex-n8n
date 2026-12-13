#!/usr/bin/env bash
# Imports n8n/workflows/*.json into the running n8n service and publishes the two triggered workflows.
# Each file carries a fixed workflow id, so running this again updates the workflows instead of adding copies.
# Extra compose files go through COMPOSE_FILE, for example COMPOSE_FILE=docker-compose.yml:override.yml.
set -euo pipefail
cd "$(dirname "$0")/.."

n8n() { docker compose exec -T n8n n8n "$@"; }

n8n import:workflow --separate --input=/workflows
for id in LendLoopNotify01 LendLoopOverdue1; do
  n8n publish:workflow --id="$id"
done
n8n list:workflow
