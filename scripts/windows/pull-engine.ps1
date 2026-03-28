param(
  [string]$Image = 'ghcr.io/brennovmh/arriba-ui-engine:2026.03-hg38-v1'
)
$ErrorActionPreference = 'Stop'
docker pull $Image
