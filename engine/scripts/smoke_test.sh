#!/usr/bin/env bash
set -euo pipefail

IMAGE="${1:-ghcr.io/brennovmh/arriba-ui-engine:2026.03-hg38-v1}"
WORKDIR="$(mktemp -d)"
trap 'rm -rf "${WORKDIR}"' EXIT

mkdir -p "${WORKDIR}/input" "${WORKDIR}/output" "${WORKDIR}/references"

echo "[smoke] inspecting image ${IMAGE}"
docker image inspect "${IMAGE}" >/dev/null

echo "[smoke] validating container entrypoint"
docker run --rm \
  --mount "type=bind,source=${WORKDIR}/input,target=/data/input" \
  --mount "type=bind,source=${WORKDIR}/output,target=/data/output" \
  --mount "type=bind,source=${WORKDIR}/references,target=/data/references" \
  --entrypoint /usr/bin/env \
  "${IMAGE}" \
  bash -lc '
    set -euo pipefail
    echo "[smoke] STAR: $(command -v STAR)"
    echo "[smoke] arriba: $(command -v arriba)"
    echo "[smoke] Rscript: $(command -v Rscript)"
    test -f /opt/arriba-ui/draw_fusions.R
    STAR --version
    arriba -h >/dev/null
    Rscript --version
    echo "[smoke] draw_fusions.R: /opt/arriba-ui/draw_fusions.R"
  '

echo "[smoke] engine image is ready"
