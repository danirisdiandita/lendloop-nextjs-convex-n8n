#!/usr/bin/env bash
# Imports n8n/workflows/*.json into the running n8n service and publishes all three workflows.
# n8n 3.x runs an error workflow only while it is published, so the error handler is published too.
# Each file carries a fixed workflow id, so running this again updates the workflows instead of adding copies.
# The files are copied in rather than read from the /workflows mount, which follows whichever checkout started the stack.
# Extra compose files go through COMPOSE_FILE, for example COMPOSE_FILE=docker-compose.yml:override.yml.
set -euo pipefail
cd "$(dirname "$0")/.."

n8n() { docker compose exec -T n8n n8n "$@"; }

docker compose exec -T n8n sh -c 'rm -rf /tmp/lendloop-workflows && mkdir /tmp/lendloop-workflows'
docker compose cp n8n/workflows/. n8n:/tmp/lendloop-workflows/
n8n import:workflow --separate --input=/tmp/lendloop-workflows
for id in LendLoopErrors01 LendLoopNotify01 LendLoopOverdue1; do
  n8n publish:workflow --id="$id"
done
n8n list:workflow
