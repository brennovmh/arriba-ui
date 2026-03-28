import { mkdtemp, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { describe, expect, it } from 'vitest';
import { validateInput } from '../src/main/services/inputValidator';

describe('inputValidator', () => {
  it('aceita entrada válida', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'arriba-ui-validator-'));
    const r1 = join(dir, 's_R1.fastq');
    const r2 = join(dir, 's_R2.fastq');

    await writeFile(r1, '@read\nACGT\n+\n!!!!\n');
    await writeFile(r2, '@read\nACGT\n+\n!!!!\n');

    await expect(
      validateInput({
        sampleName: 'SampleA',
        fastqR1: r1,
        fastqR2: r2,
        outputDir: dir,
        genomePreset: 'hg38'
      })
    ).resolves.not.toThrow();
  });
});
