# Homologação do Pacote de Referências

Este documento descreve o procedimento mínimo para validar o primeiro pacote oficial de referências usado pelo Arriba UI.

## Objetivo

Confirmar que o pacote ZIP de referências:

- está no formato esperado pelo aplicativo
- é importado corretamente pelo Setup Assistant
- libera a análise sem intervenção manual adicional
- funciona em um teste prático em Windows 10/11

## Estrutura esperada do pacote

A raiz do pacote deve conter:

```text
reference-package.json
references/hg38/star/
references/hg38/annotation.gtf
references/hg38/genome.fa
references/hg38/blacklist.tsv.gz
references/hg38/known_fusions.tsv.gz
references/hg38/protein_domains.gff3
```

Use o template em [resources/reference-package.template.json](/home/arriba-ui/resources/reference-package.template.json).

## Pré-validação local

1. Montar a pasta raiz do pacote com a estrutura esperada.
2. Revisar `reference-package.json` e confirmar:
   `version`
   `referenceSet`
   `genomePreset`
3. Validar a pasta antes de gerar o ZIP:

```bash
npm run references:validate -- <package-root>
```

4. Gerar o ZIP oficial no Windows:

```powershell
./scripts/windows/new-reference-package.ps1 `
  -SourceRoot C:\arriba-package-root `
  -OutputZip C:\dist\arriba-hg38-2026.03-hg38-v1.zip
```

## Ambiente de homologação

Executar o teste em uma máquina Windows 10/11 com:

- WSL2 funcional
- Docker Desktop instalado
- Docker Desktop configurado com Linux containers
- aplicativo Arriba UI compilado ou instalado

## Procedimento de homologação

1. Abrir o Arriba UI.
2. Validar o ambiente no Setup Assistant.
3. Baixar ou validar a imagem da engine.
4. Importar o pacote ZIP de referências.
5. Confirmar que o status de referências muda para pronto.
6. Confirmar que o ambiente completo muda para pronto.
7. Rodar primeiro um teste com FASTQ sintético.
8. Se o teste sintético passar, rodar um caso real controlado.

## Critérios de aprovação

O pacote só deve ser considerado homologado se:

- a importação do ZIP concluir sem erro
- as referências forem detectadas como prontas
- a análise iniciar sem bloqueio de setup
- o pipeline terminar sem falha operacional
- o app gerar os artefatos esperados

## Artefatos a conferir após execução

No diretório de saída da análise, conferir:

- `arriba/fusions.tsv`
- `arriba/fusions.discarded.tsv`
- `figures/`
- relatório HTML
- `logs/run-context.json`
- `logs/command-audit.json`

## Registro de falhas

Se houver erro, registrar:

- mensagem exibida na UI
- etapa em que a falha ocorreu
- pacote ZIP utilizado
- máquina Windows usada no teste
- conteúdo relevante dos logs

## Resultado final

Ao fim da homologação, registrar um destes estados:

- `Aprovado para teste interno`
- `Aprovado com ressalvas`
- `Reprovado`
