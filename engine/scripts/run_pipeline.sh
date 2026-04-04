#!/usr/bin/env bash
set -euo pipefail

log() {
  local scope="$1"
  shift
  echo "[${scope}] $*"
}

SAMPLE_NAME="${SAMPLE_NAME:-sample}"
THREADS="${THREADS:-8}"
REFERENCE_VERSION="${REFERENCE_VERSION:-unknown}"
INPUT_R1_PATH="${INPUT_R1_PATH:-/data/input/R1.fastq}"
INPUT_R2_PATH="${INPUT_R2_PATH:-/data/input/R2.fastq}"
REFERENCE_ROOT="${REFERENCE_ROOT:-/data/references}"
ARRIBA_EXTRA_ARGS_FILE="${ARRIBA_EXTRA_ARGS_FILE:-/data/output/logs/arriba-extra-args.txt}"
ARRIBA_UI_SMOKE_TEST="${ARRIBA_UI_SMOKE_TEST:-0}"

WORKSPACE="/data"
R1="${INPUT_R1_PATH}"
R2="${INPUT_R2_PATH}"
OUT="${WORKSPACE}/output"
REF_ROOT="${REFERENCE_ROOT}/references/hg38"

STAR_INDEX="${REF_ROOT}/star"
ANNOTATION="${REF_ROOT}/annotation.gtf"
GENOME="${REF_ROOT}/genome.fa"
BLACKLIST="${REF_ROOT}/blacklist.tsv.gz"
KNOWN_FUSIONS="${REF_ROOT}/known_fusions.tsv.gz"
PROTEIN_DOMAINS="${REF_ROOT}/protein_domains.gff3"

STAR_DIR="${OUT}/star"
ARRIBA_DIR="${OUT}/arriba"
FIG_DIR="${OUT}/figures"
LOG_DIR="${OUT}/logs"

mkdir -p "${STAR_DIR}" "${ARRIBA_DIR}" "${FIG_DIR}" "${LOG_DIR}"

log validation "Reference version: ${REFERENCE_VERSION}"
log validation "FASTQ R1: ${R1}"
log validation "FASTQ R2: ${R2}"
log validation "Reference root: ${REF_ROOT}"
log validation "Threads: ${THREADS}"
log validation "Smoke test mode: ${ARRIBA_UI_SMOKE_TEST}"

if [[ "${ARRIBA_UI_SMOKE_TEST}" == "1" ]]; then
  log prepare-environment "Executando pipeline smoke test"
  test -f "${R1}"
  test -f "${R2}"
  command -v STAR >/dev/null
  command -v arriba >/dev/null
  command -v Rscript >/dev/null
  test -f /opt/arriba-ui/draw_fusions.R

  cat > "${ARRIBA_DIR}/fusions.tsv" <<'EOF'
#gene1	gene2	breakpoint1	breakpoint2	confidence	reading_frame	split_reads1	split_reads2	discordant_mates
EML4	ALK	chr2:42522694	chr2:29446394	high	in-frame	12	10	25
EOF

  cat > "${ARRIBA_DIR}/fusions.discarded.tsv" <<'EOF'
#gene1	gene2	reason
NA	NA	smoke-test-placeholder
EOF

  cat > "${LOG_DIR}/engine-metadata.json" <<EOF
{
  "sampleName": "${SAMPLE_NAME}",
  "referenceVersion": "${REFERENCE_VERSION}",
  "threads": "${THREADS}",
  "inputR1": "${R1}",
  "inputR2": "${R2}",
  "mode": "smoke-test"
}
EOF

  cat > "${LOG_DIR}/smoke-summary.json" <<EOF
{
  "star": "$(command -v STAR)",
  "arriba": "$(command -v arriba)",
  "rscript": "$(command -v Rscript)",
  "drawFusions": "/opt/arriba-ui/draw_fusions.R",
  "outputRoot": "${OUT}"
}
EOF

  printf 'smoke-test-figure\n' > "${FIG_DIR}/fusion-1.png"
  log finalization "Pipeline smoke test concluído com sucesso"
  exit 0
fi

for required_file in "${R1}" "${R2}" "${ANNOTATION}" "${GENOME}" "${BLACKLIST}" "${KNOWN_FUSIONS}" "${PROTEIN_DOMAINS}"; do
  if [[ ! -f "${required_file}" ]]; then
    log validation "Arquivo obrigatório ausente: ${required_file}"
    exit 2
  fi
done

if [[ ! -d "${STAR_INDEX}" ]]; then
  log validation "Índice STAR ausente: ${STAR_INDEX}"
  exit 3
fi

READ_COMMAND=()
if [[ "${R1}" == *.gz || "${R2}" == *.gz ]]; then
  READ_COMMAND=(--readFilesCommand zcat)
fi

STAR_PREFIX="${STAR_DIR}/${SAMPLE_NAME}."
BAM="${STAR_PREFIX}Aligned.out.bam"
FUSIONS="${ARRIBA_DIR}/fusions.tsv"
DISCARDED="${ARRIBA_DIR}/fusions.discarded.tsv"

log star "Iniciando alinhamento STAR"

STAR \
  --runThreadN "${THREADS}" \
  --genomeDir "${STAR_INDEX}" \
  --readFilesIn "${R1}" "${R2}" \
  "${READ_COMMAND[@]}" \
  --outFileNamePrefix "${STAR_PREFIX}" \
  --outSAMtype BAM Unsorted \
  --outSAMunmapped Within \
  --outFilterMultimapNmax 50 \
  --chimSegmentMin 10 \
  --chimOutType WithinBAM HardClip \
  --chimJunctionOverhangMin 10 \
  --chimScoreDropMax 30 \
  --chimScoreJunctionNonGTAG 0 \
  --chimScoreSeparation 1 \
  --chimSegmentReadGapMax 3

log arriba "Iniciando Arriba"

ARRIBA_EXTRA_ARGS=()
if [[ -f "${ARRIBA_EXTRA_ARGS_FILE}" ]]; then
  while IFS= read -r line; do
    if [[ -n "${line}" ]]; then
      ARRIBA_EXTRA_ARGS+=("${line}")
    fi
  done < "${ARRIBA_EXTRA_ARGS_FILE}"
fi

arriba \
  -x "${BAM}" \
  -o "${FUSIONS}" \
  -O "${DISCARDED}" \
  -a "${GENOME}" \
  -g "${ANNOTATION}" \
  -b "${BLACKLIST}" \
  -k "${KNOWN_FUSIONS}" \
  -t "${KNOWN_FUSIONS}" \
  -p "${PROTEIN_DOMAINS}" \
  "${ARRIBA_EXTRA_ARGS[@]}"

cat > "${LOG_DIR}/engine-metadata.json" <<EOF
{
  "sampleName": "${SAMPLE_NAME}",
  "referenceVersion": "${REFERENCE_VERSION}",
  "threads": "${THREADS}",
  "inputR1": "${R1}",
  "inputR2": "${R2}",
  "bam": "${BAM}",
  "fusions": "${FUSIONS}"
}
EOF

if [[ -s "${FUSIONS}" ]] && [[ $(grep -vc '^#' "${FUSIONS}") -gt 1 ]]; then
  log draw-fusions "Gerando figuras"
  if ! Rscript /opt/arriba-ui/draw_fusions.R \
    -f "${FUSIONS}" \
    -a "${ANNOTATION}" \
    -p "${PROTEIN_DOMAINS}" \
    -o "${FIG_DIR}"; then
    log draw-fusions "draw_fusions.R retornou erro; pipeline seguirá com tabelas e sem figuras"
  fi
else
  log draw-fusions "Nenhuma fusão elegível para draw_fusions.R"
fi

log finalization "Pipeline concluído com sucesso"
