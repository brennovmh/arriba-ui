param(
  [string]$Image = 'ghcr.io/brennovmh/arriba-ui-engine:2026.03-hg38-v1',
  [switch]$Pipeline
)

$ErrorActionPreference = 'Stop'

$repoRoot = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$bashScript = if ($Pipeline) {
  Join-Path $repoRoot 'engine/scripts/pipeline_smoke_test.sh'
} else {
  Join-Path $repoRoot 'engine/scripts/smoke_test.sh'
}

if (-not (Test-Path $bashScript)) {
  throw "Smoke test script not found: $bashScript"
}

bash $bashScript $Image
