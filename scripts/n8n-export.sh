#!/usr/bin/env bash
# Exports the three LendLoop workflows from the running n8n service into n8n/workflows/, keeping only
# what an import needs. Instance state (version ids, timestamps, static data, sharing) is dropped.
# Extra compose files go through COMPOSE_FILE, for example COMPOSE_FILE=docker-compose.yml:override.yml.
set -euo pipefail
cd "$(dirname "$0")/.."

export_workflow() {
  local id=$1 file=$2
  docker compose exec -T n8n sh -c "n8n export:workflow --id=$id --output=/tmp/$file.raw.json >/dev/null && node -e '
    const fs = require(\"fs\");
    const [wf] = [].concat(JSON.parse(fs.readFileSync(\"/tmp/$file.raw.json\", \"utf8\")));
    const { id, name, nodes, connections, settings } = wf;
    fs.writeFileSync(\"/tmp/$file.json\", JSON.stringify({ id, name, active: false, nodes, connections, settings }, null, 2) + \"\n\");
  '"
  docker compose cp "n8n:/tmp/$file.json" "n8n/workflows/$file.json"
  echo "exported $id to n8n/workflows/$file.json"
}

export_workflow LendLoopNotify01 request-notification
export_workflow LendLoopOverdue1 overdue-reminders
export_workflow LendLoopErrors01 error-handler
