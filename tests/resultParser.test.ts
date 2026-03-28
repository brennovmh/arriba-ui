import { mkdtemp, writeFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { describe, expect, it } from 'vitest';
import { collectFusionFigures, parseFusionTsv } from '../src/main/services/resultParser';

describe('resultParser', () => {
  it('parseia fusion.tsv com colunas esperadas', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'arriba-ui-test-'));
    const tsv = join(dir, 'fusions.tsv');

    await writeFile(
      tsv,
      [
        '# comment',
        'gene1\tgene2\tbreakpoint1\tbreakpoint2\tconfidence\treading_frame\tsplit_reads1\tsplit_reads2\tdiscordant_mates',
        'EML4\tALK\t2:42522600\t2:29446394\thigh\tin-frame\t14\t9\t31'
      ].join('\n'),
      'utf-8'
    );

    const rows = await parseFusionTsv(tsv);
    expect(rows).toHaveLength(1);
    expect(rows[0].gene1).toBe('EML4');
    expect(rows[0].gene2).toBe('ALK');
  });

  it('lista figuras png/pdf', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'arriba-ui-fig-'));
    await mkdir(join(dir, 'figs'));

    await writeFile(join(dir, 'figs', 'a.png'), 'x');
    await writeFile(join(dir, 'figs', 'b.pdf'), 'x');
    await writeFile(join(dir, 'figs', 'ignore.txt'), 'x');

    const figs = await collectFusionFigures(join(dir, 'figs'));
    expect(figs).toHaveLength(2);
  });
});
