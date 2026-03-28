# Arriba UI

Aplicação desktop para Windows 10/11, construída com Electron + React + TypeScript, para detecção de fusões gênicas em RNA-seq a partir de FASTQ pareado.

## Arquitetura atual

O projeto foi migrado da estratégia antiga baseada em binários nativos no Windows para a arquitetura alvo:

- GUI nativa Windows via Electron
- engine Linux local em container
- Docker Desktop como runtime operacional
- WSL2 como backend Linux do Docker
- Setup Assistant guiado na primeira execução
- referências fora da imagem, versionadas em `%LOCALAPPDATA%\ArribaUI\references`

O fluxo principal permanece:

`FASTQ R1/R2 -> STAR -> Arriba -> draw_fusions.R -> resultados + relatório`

Entrada BAM não é priorizada nesta fase.

## O que foi mantido

- tela principal de análise
- logs em tempo real
- barra de progresso por etapas
- parsing de `fusions.tsv`
- coleta de figuras
- geração de relatório HTML
- instalador Windows via `electron-builder` + `NSIS`

## O que foi removido

- toolchain local no Windows para `STAR`, `arriba`, `draw_fusions.R` e `Rscript`
- dependência de executáveis em `resources/bootstrap/tools/windows/...`
- documentação que sugeria manter execução bioinformática nativa no Windows

## Componentes principais

### GUI

- `src/renderer/src/App.tsx`
- `src/renderer/src/components/EnvironmentStatusPanel.tsx`
- `src/renderer/src/components/SetupAssistant.tsx`

A UI bloqueia a execução até o ambiente ficar pronto e mantém o Setup Assistant como porta de entrada.

### Runtime Manager

- `src/main/services/environmentService.ts`
- `src/main/services/dockerRuntimeManager.ts`

Responsabilidades:

- validar `wsl`
- validar instalação e atualização do WSL2
- validar distro Linux funcional
- validar Docker Desktop
- validar `docker --version`
- validar `docker info`
- validar backend Linux do Docker
- validar presença local da imagem da engine

### Reference Manager

- `src/main/services/referenceManager.ts`
- `resources/manifests/hg38-v1.json`

Responsabilidades:

- armazenar referências em `%LOCALAPPDATA%\ArribaUI\references\<version>`
- validar layout esperado
- suportar staging manual ou download publicado
- expor caminhos host para bind mount no container

### Pipeline Runner

- `src/main/services/pipelineRunner.ts`
- `engine/scripts/run_pipeline.sh`

Responsabilidades:

- preparar diretórios de saída por execução
- montar FASTQ, output e references no container
- executar `docker run`
- capturar stdout/stderr em tempo real
- preservar etapas lógicas da UI

### Engine containerizada

- `engine/Dockerfile`
- `engine/scripts/entrypoint.sh`
- `engine/scripts/run_pipeline.sh`

Ferramentas instaladas:

- `STAR`
- `arriba`
- `R` / `Rscript`
- `draw_fusions.R`

## Setup Assistant

Na primeira execução, o app abre o Setup Assistant antes de liberar a tela principal.

Estados exibidos:

- `not_detected`
- `detected`
- `needs_update`
- `ready`
- `error`
- `requires_user_action`

Ações disponíveis:

- revalidar ambiente
- verificar WSL novamente
- abrir instruções de instalação do Docker Desktop
- baixar imagem da engine
- preparar referências

Importante:

- o app automatiza checagens e algumas ações
- a instalação do Docker Desktop continua sendo manual
- instalação/atualização do WSL pode exigir privilégio administrativo
- algumas mudanças podem exigir reinício do Windows

## Referências

As referências grandes ficam fora da imagem e fora do diretório de instalação do app.

Diretório alvo:

```text
%LOCALAPPDATA%\ArribaUI\references\2026.03-hg38-v1
```

O manifesto atual está em `resources/manifests/hg38-v1.json` e usa o schema novo:

- `distribution.status`
- `distribution.channel`
- `requiredPaths`
- `artifacts`

Estado atual do manifesto:

- `status: staged`
- `channel: manual`

Isso significa que a estrutura final já está definida, mas os artefatos ainda não foram publicados com URLs e checksums finais. O app já suporta o layout final e aceita staging manual das referências.

## Engine Docker

Imagem esperada pela GUI:

```text
ghcr.io/brennovmh/arriba-ui-engine:2026.03-hg38-v1
```

Build local da engine:

```bash
npm run engine:build
```

Pull manual da engine:

```bash
npm run engine:pull
```

## Estrutura de saída

Cada execução cria um diretório próprio:

```text
<outputDir>/<sample>_<timestamp>/
  star/
  arriba/
    fusions.tsv
    fusions.discarded.tsv
  figures/
  logs/
  report/
```

Arquivos auxiliares relevantes:

- `logs/arriba-extra-args.txt`
- `logs/command-audit.json`
- `logs/engine-metadata.json`

## Desenvolvimento local

Pré-requisitos para desenvolvimento:

- Node.js
- npm
- Docker Desktop
- WSL2

Executar em desenvolvimento:

```bash
npm install
npm run dev
```

Executar testes:

```bash
npm test
```

## Build do instalador Windows

Gerar build da aplicação:

```bash
npm run build
```

Gerar instalador `.exe` com NSIS:

```bash
npm run dist:win
```

O instalador empacota apenas a GUI. Docker Desktop e WSL2 não são embutidos no instalador e continuam sendo preparados pelo Setup Assistant dentro do app.

## Limitações atuais

- o manifesto de referências ainda não está em modo `published`
- o fluxo de download automático das referências só ficará operacional após publicação dos artefatos com checksums finais
- a distribuição produtiva da imagem da engine depende de publicação no registry alvo
- a validação foi estruturada para Windows, mas o ambiente desta branch ainda não substitui um ciclo de teste real em Windows 10/11

## Próximos passos

- publicar a imagem da engine em registry estável
- publicar pacote versionado de referências com SHA-256 final
- adicionar testes de integração em máquina Windows com Docker Desktop + WSL2
- evoluir o Setup Assistant com instruções contextuais por erro
