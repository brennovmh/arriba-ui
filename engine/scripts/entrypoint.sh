#!/usr/bin/env bash
set -euo pipefail

echo "[engine] Arriba UI engine started"
echo "[engine] Sample: ${SAMPLE_NAME:-unknown}"
echo "[engine] Workspace: $(pwd)"

exec "$@"
