#!/usr/bin/env bash
set -euo pipefail

IMAGE="${1:-ghcr.io/brennovmh/arriba-ui-engine:2026.03-hg38-v1}"
WORKDIR="$(mktemp -d)"
trap 'rm -rf "${WORKDIR}"' EXIT

INPUT_DIR="${WORKDIR}/input"
OUTPUT_DIR="${WORKDIR}/output"
REFERENCE_DIR="${WORKDIR}/references"

mkdir -p "${INPUT_DIR}" "${OUTPUT_DIR}/logs" "${REFERENCE_DIR}"

cat > "${INPUT_DIR}/sample_R1.fastq" <<'EOF'
@SEQ_ID_1/1
ACGTACGTACGT
+
FFFFFFFFFFFF
EOF

cat > "${INPUT_DIR}/sample_R2.fastq" <<'EOF'
@SEQ_ID_1/2
TGCATGCATGCA
+
FFFFFFFFFFFF
EOF

cat > "${OUTPUT_DIR}/logs/arriba-extra-args.txt" <<'EOF'
-c
high
EOF

echo "[pipeline-smoke] running engine pipeline smoke test against ${IMAGE}"
docker image inspect "${IMAGE}" >/dev/null

docker run --rm \
  --mount "type=bind,source=${INPUT_DIR},target=/data/input,readonly" \
  --mount "type=bind,source=${OUTPUT_DIR},target=/data/output" \
  --mount "type=bind,source=${REFERENCE_DIR},target=/data/references" \
  -e SAMPLE_NAME=smoke_sample \
  -e THREADS=2 \
  -e REFERENCE_VERSION=smoke \
  -e INPUT_R1_PATH=/data/input/sample_R1.fastq \
  -e INPUT_R2_PATH=/data/input/sample_R2.fastq \
  -e REFERENCE_ROOT=/data/references \
  -e ARRIBA_EXTRA_ARGS_FILE=/data/output/logs/arriba-extra-args.txt \
  -e ARRIBA_UI_SMOKE_TEST=1 \
  "${IMAGE}" \
  /opt/arriba-ui/run_pipeline.sh

test -f "${OUTPUT_DIR}/arriba/fusions.tsv"
test -f "${OUTPUT_DIR}/arriba/fusions.discarded.tsv"
test -f "${OUTPUT_DIR}/logs/engine-metadata.json"
test -f "${OUTPUT_DIR}/logs/smoke-summary.json"
test -f "${OUTPUT_DIR}/figures/fusion-1.png"

grep -q 'EML4' "${OUTPUT_DIR}/arriba/fusions.tsv"
grep -q '"mode": "smoke-test"' "${OUTPUT_DIR}/logs/engine-metadata.json"

echo "[pipeline-smoke] output generated under ${OUTPUT_DIR}"
echo "[pipeline-smoke] pipeline smoke test passed"
