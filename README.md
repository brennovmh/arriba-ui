# Arriba UI

Aplicação desktop para Windows 10/11 com `Electron + React + TypeScript` na GUI e execução bioinformática local em engine Linux via `Docker Desktop + WSL2`.

## Estratégia oficial

O projeto não usa mais `STAR.exe`, `arriba.exe`, `Rscript.exe` ou `draw_fusions.R` locais no Windows.

Arquitetura atual:

- GUI Windows: Electron + React + TypeScript
- Backend Linux local: WSL2
- Runtime da engine: Docker Desktop em Linux containers
- PipelineRunner: `docker run` com bind mounts
- Referências: fora da imagem, versionadas em `%LOCALAPPDATA%\ArribaUI\references\<version>`
- Onboarding: Setup Assistant na UI

Fluxo:

```text
FASTQ R1/R2 -> STAR -> Arriba -> draw_fusions.R -> relatório + figuras + TSVs
```

## O que foi aposentado

Não existe mais dependência pública do layout antigo:

- `resources/bootstrap/tools/windows/STAR/STAR.exe`
- `resources/bootstrap/tools/windows/arriba/arriba.exe`
- `resources/bootstrap/tools/windows/arriba/draw_fusions.R`
- `resources/bootstrap/tools/windows/R/bin/Rscript.exe`
- qualquer `ToolchainManager` voltado a executáveis Windows locais

## Módulos centrais

### Runtime e ambiente

- `src/main/services/dockerRuntimeManager.ts`
- `src/main/services/environmentService.ts`

Responsabilidades:

- validar `wsl --status`
- validar `wsl --version`
- validar `docker --version`
- validar `docker info`
- validar backend Linux do Docker
- validar presença da imagem da engine
- disparar pull da engine
- montar FASTQ, saída e referências no container

### Referências externas

- `src/main/services/referenceManager.ts`
- `resources/manifests/hg38-v1.json`

Layout no host:

```text
%LOCALAPPDATA%\ArribaUI\references\2026.03-hg38-v1\
  references\hg38\star\
  references\hg38\annotation.gtf
  references\hg38\genome.fa
  references\hg38\blacklist.tsv.gz
  references\hg38\known_fusions.tsv.gz
  references\hg38\protein_domains.gff3
  STAGING_INSTRUCTIONS.txt
  reference-installation.json
```

Pacote ZIP esperado para importação:

```text
reference-package.json
references/hg38/star/
references/hg38/annotation.gtf
references/hg38/genome.fa
references/hg38/blacklist.tsv.gz
references/hg38/known_fusions.tsv.gz
references/hg38/protein_domains.gff3
```

Metadata mínima em `reference-package.json`:

```json
{
  "version": "2026.03-hg38-v1",
  "referenceSet": "arriba-hg38",
  "genomePreset": "hg38"
}
```

Template pronto no repositório:

```text
resources/reference-package.template.json
```

Validação local do pacote montado:

```bash
npm run references:validate -- <package-root>
```

Geração do ZIP oficial no Windows a partir de uma pasta já organizada com `references/hg38/...`:

```powershell
./scripts/windows/new-reference-package.ps1 `
  -SourceRoot C:\arriba-package-root `
  -OutputZip C:\dist\arriba-hg38-2026.03-hg38-v1.zip
```

## O que falta para fechar o pacote real

Para fechar o primeiro pacote oficial de referências, é necessário concluir estes itens:

1. Reunir os artefatos reais que o pipeline espera:
   - `references/hg38/star/`
   - `references/hg38/annotation.gtf`
   - `references/hg38/genome.fa`
   - `references/hg38/blacklist.tsv.gz`
   - `references/hg38/known_fusions.tsv.gz`
   - `references/hg38/protein_domains.gff3`
2. Montar a pasta raiz do pacote com a estrutura exata:

```text
<package-root>/
  reference-package.json
  references/
    hg38/
      star/
      annotation.gtf
      genome.fa
      blacklist.tsv.gz
      known_fusions.tsv.gz
      protein_domains.gff3
```

3. Preencher `reference-package.json` com a metadata compatível com o manifesto atual:

```json
{
  "version": "2026.03-hg38-v1",
  "referenceSet": "arriba-hg38",
  "genomePreset": "hg38"
}
```

4. Validar a pasta antes de gerar o ZIP:

```bash
npm run references:validate -- <package-root>
```

5. Gerar o ZIP oficial e usar esse arquivo na homologação Windows.

Layout no container:

```text
/data/references
```

### Pipeline

- `src/main/services/pipelineRunner.ts`
- `engine/scripts/run_pipeline.sh`

O app executa:

```bash
docker run --rm \
  --platform linux/amd64 \
  --mount type=bind,source=<input>,target=/data/input,readonly \
  --mount type=bind,source=<output>,target=/data/output \
  --mount type=bind,source=<refs>,target=/data/references,readonly \
  ghcr.io/brennovmh/arriba-ui-engine:2026.03-hg38-v1 \
  /opt/arriba-ui/run_pipeline.sh
```

Etapas preservadas na UI:

- `validation`
- `prepare-environment`
- `star-alignment`
- `arriba`
- `draw-fusions`
- `finalization`

### Engine containerizada

- `engine/Dockerfile`
- `engine/scripts/entrypoint.sh`
- `engine/scripts/run_pipeline.sh`

A imagem contém:

- `STAR`
- `arriba`
- `R`
- `Rscript`
- `draw_fusions.R`
- dependências mínimas para gerar figuras

As referências não ficam embutidas na imagem.

## Setup Assistant

Componentes:

- `src/renderer/src/App.tsx`
- `src/renderer/src/components/EnvironmentStatusPanel.tsx`
- `src/renderer/src/components/SetupAssistant.tsx`

Checagens reais implementadas:

- `wsl --status`
- `wsl --version`
- `wsl -l -q`
- `wsl -e sh -lc "echo ARRIBA_UI_WSL_OK"`
- `docker --version`
- `docker info --format '{{json .}}'`
- `docker info --format '{{.OSType}}|{{.ServerVersion}}'`
- `docker image inspect`
- presença das referências locais

Estados usados pela UI:

- `not_detected`
- `detected`
- `needs_update`
- `ready`
- `error`
- `requires_user_action`

Ações disponíveis:

- Revalidar ambiente
- Verificar WSL novamente
- Baixar imagem da engine
- Importar pacote ZIP de referências
- Abrir instruções do Docker Desktop

## Engine image

Imagem esperada pela aplicação:

```text
ghcr.io/brennovmh/arriba-ui-engine:2026.03-hg38-v1
```

Build local:

```bash
npm run engine:build
```

Smoke test local da imagem:

```bash
npm run engine:test
```

Smoke test do `run_pipeline.sh` com dados sintéticos:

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

Pull manual:

```bash
npm run engine:pull
```

Diagnóstico rápido no Windows:

```powershell
./scripts/windows/check-environment.ps1
```

Smoke test da engine no Windows:

```powershell
./scripts/windows/test-engine.ps1
```

Smoke test do pipeline no Windows:

```powershell
./scripts/windows/test-engine.ps1 -Pipeline
```

## Desenvolvimento

Pré-requisitos:

- Node.js 22+
- npm
- Docker Desktop com Linux containers
- WSL2 funcional

Executar:

```bash
npm install
npm run dev
```

Testar:

```bash
npm test
```

Build:

```bash
npm run build
```

Instalador Windows:

```bash
npm run dist:win
```

## Limitações reais neste momento

- o manifesto `resources/manifests/hg38-v1.json` ainda está em `distribution.status=staged` e `channel=manual`
- por isso, o fluxo principal atual é importar um pacote ZIP oficial de referências; o app não baixa artefatos reais de produção por URL ainda
- a engine Docker já está preparada para runtime real, porém a publicação da imagem no registry continua sendo uma etapa operacional separada do código
- a validação automatizada nesta branch não substitui um teste final em Windows 10/11 com Docker Desktop + WSL2
