# Arriba UI Engine

Engine Linux usada pela GUI Windows do Arriba UI.

## Objetivo

Separar a execução bioinformática da GUI Electron. A aplicação desktop continua nativa no Windows, enquanto o pipeline roda localmente em container Linux via Docker Desktop + WSL2.

## Conteúdo da imagem

- `STAR`
- `arriba`
- `R` / `Rscript`
- `draw_fusions.R`
- `entrypoint.sh`
- `run_pipeline.sh`

## Build

```bash
docker build -t ghcr.io/brennovmh/arriba-ui-engine:2026.03-hg38-v1 ./engine
```

ou:

```bash
npm run engine:build
```

## Smoke test local

Executa um teste rápido da imagem já buildada ou já puxada localmente. O teste sobe o container e valida:

- `STAR`
- `arriba`
- `Rscript`
- `/opt/arriba-ui/draw_fusions.R`

Via npm:

```bash
npm run engine:test
```

Smoke test do `run_pipeline.sh` com FASTQ sintético e saídas reais:

```bash
npm run engine:test:pipeline
```

Build + smoke test:

```bash
npm run engine:build:test
```

Build + smoke test do pipeline:

```bash
npm run engine:build:test:pipeline
```

Via PowerShell no Windows:

```powershell
./scripts/windows/test-engine.ps1
```

Smoke test do pipeline no Windows:

```powershell
./scripts/windows/test-engine.ps1 -Pipeline
```

## Convenções de runtime

Bind mounts esperados:

- `/data/input`
- `/data/output`
- `/data/references`

Variáveis de ambiente principais:

- `SAMPLE_NAME`
- `THREADS`
- `REFERENCE_VERSION`
- `INPUT_R1_PATH`
- `INPUT_R2_PATH`
- `REFERENCE_ROOT`
- `ARRIBA_EXTRA_ARGS_FILE`

## Saída

O script `run_pipeline.sh` gera:

- `star/`
- `arriba/fusions.tsv`
- `arriba/fusions.discarded.tsv`
- `figures/`
- `logs/engine-metadata.json`
- `logs/run-context.json` via GUI

## Observação

A imagem não embute índices nem referências grandes. O versionamento das referências é independente da versão da engine e fica sob responsabilidade da GUI.
