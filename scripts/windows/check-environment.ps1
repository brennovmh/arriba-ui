$ErrorActionPreference = 'Continue'
Write-Host "WSL status"
wsl --status
Write-Host "WSL version"
wsl --version
Write-Host "WSL distros"
wsl -l -v
Write-Host "WSL functional probe"
wsl -e sh -lc "echo ARRIBA_UI_WSL_OK"
Write-Host "Docker version"
docker --version
Write-Host "Docker info"
docker info --format '{{.OSType}}|{{.ServerVersion}}'
Write-Host "Engine image"
docker image inspect ghcr.io/brennovmh/arriba-ui-engine:2026.03-hg38-v1 --format '{{.Id}}|{{index .Config.Labels "org.opencontainers.image.version"}}'
