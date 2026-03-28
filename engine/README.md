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

## Convenções de runtime

Bind mounts esperados:

- `/workspace/input/<fastq_real>`
- `/workspace/output`
- `/workspace/references`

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

## Observação

A imagem não embute índices nem referências grandes. O versionamento das referências é independente da versão da engine e fica sob responsabilidade da GUI.
