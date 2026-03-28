import { promises as fs } from 'node:fs';
import { join } from 'node:path';
import type { AnalysisInput, AnalysisResult } from '../../shared/types';
import { ensureDir } from '../utils/fsUtils';

export async function generateHtmlReport(input: AnalysisInput, result: AnalysisResult): Promise<string> {
  const reportDir = join(result.outputRoot, 'report');
  await ensureDir(reportDir);

  const rows = result.fusions
    .slice(0, 50)
    .map(
      (f) =>
        `<tr><td>${f.gene1}</td><td>${f.gene2}</td><td>${f.breakpoint1}</td><td>${f.breakpoint2}</td><td>${f.confidence}</td><td>${f.readingFrame}</td></tr>`
    )
    .join('');

  const imageList = result.figures
    .map((path) => `<li>${path}</li>`)
    .join('');

  const html = `<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <title>Relatório Arriba UI - ${input.sampleName}</title>
  <style>
    body { font-family: Segoe UI, sans-serif; margin: 24px; color: #1f2937; }
    h1, h2 { margin: 0 0 12px 0; }
    .meta { margin-bottom: 20px; }
    table { border-collapse: collapse; width: 100%; margin-top: 12px; }
    th, td { border: 1px solid #d1d5db; padding: 8px; text-align: left; font-size: 13px; }
    th { background: #f3f4f6; }
  </style>
</head>
<body>
  <h1>Arriba UI - Relatório</h1>
  <div class="meta">
    <p><b>Amostra:</b> ${input.sampleName}</p>
    <p><b>Início:</b> ${result.startedAt}</p>
    <p><b>Fim:</b> ${result.finishedAt}</p>
    <p><b>FASTQ R1:</b> ${input.fastqR1}</p>
    <p><b>FASTQ R2:</b> ${input.fastqR2}</p>
    <p><b>Número de fusões:</b> ${result.fusionCount}</p>
    <p><b>Status:</b> ${result.status}</p>
  </div>

  <h2>Principais Fusões</h2>
  <table>
    <thead>
      <tr><th>Gene 1</th><th>Gene 2</th><th>Breakpoint 1</th><th>Breakpoint 2</th><th>Confiança</th><th>Frame</th></tr>
    </thead>
    <tbody>
      ${rows || '<tr><td colspan="6">Nenhuma fusão detectada.</td></tr>'}
    </tbody>
  </table>

  <h2>Figuras geradas</h2>
  <ul>${imageList || '<li>Nenhuma figura gerada.</li>'}</ul>
</body>
</html>`;

  const output = join(reportDir, `${input.sampleName}_arriba_report.html`);
  await fs.writeFile(output, html, 'utf-8');
  return output;
}
