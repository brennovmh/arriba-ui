param(
  [Parameter(Mandatory = $true)]
  [string]$SourceRoot,

  [Parameter(Mandatory = $true)]
  [string]$OutputZip,

  [string]$ManifestPath = ".\resources\manifests\hg38-v1.json"
)

$ErrorActionPreference = "Stop"

$sourceRootResolved = (Resolve-Path $SourceRoot).Path
$manifestResolved = (Resolve-Path $ManifestPath).Path

$manifest = Get-Content $manifestResolved -Raw | ConvertFrom-Json

$tempRoot = Join-Path ([System.IO.Path]::GetTempPath()) ("arriba-ui-reference-package-" + [System.Guid]::NewGuid().ToString("N"))
$packageRoot = Join-Path $tempRoot $manifest.version

try {
  New-Item -ItemType Directory -Force -Path $packageRoot | Out-Null

  $metadata = [ordered]@{
    version = $manifest.version
    referenceSet = $manifest.referenceSet
    genomePreset = $manifest.genomePreset
  } | ConvertTo-Json

  Set-Content -Path (Join-Path $packageRoot "reference-package.json") -Value $metadata -Encoding utf8

  foreach ($artifact in $manifest.artifacts) {
    $sourcePath = Join-Path $sourceRootResolved $artifact.relativePath
    if (-not (Test-Path $sourcePath)) {
      throw "Missing required artifact: $($artifact.label) at $sourcePath"
    }

    $targetPath = Join-Path $packageRoot $artifact.relativePath
    $targetParent = Split-Path -Parent $targetPath
    New-Item -ItemType Directory -Force -Path $targetParent | Out-Null

    if ($artifact.kind -eq "directory-archive") {
      Copy-Item -Recurse -Force -Path $sourcePath -Destination $targetPath
    } else {
      Copy-Item -Force -Path $sourcePath -Destination $targetPath
    }
  }

  $outputParent = Split-Path -Parent $OutputZip
  if ($outputParent) {
    New-Item -ItemType Directory -Force -Path $outputParent | Out-Null
  }

  if (Test-Path $OutputZip) {
    Remove-Item -Force $OutputZip
  }

  Compress-Archive -Path (Join-Path $packageRoot "*") -DestinationPath $OutputZip
  Write-Host "Reference package created: $OutputZip"
} finally {
  if (Test-Path $tempRoot) {
    Remove-Item -Recurse -Force $tempRoot
  }
}
