import { extname } from 'node:path';
import { z } from 'zod';
import type { AnalysisInput } from '../../shared/types';
import { fileExists } from '../utils/fsUtils';
import { UserFacingError } from '../utils/errors';

const schema = z.object({
  sampleName: z.string().min(2),
  fastqR1: z.string().min(3),
  fastqR2: z.string().min(3),
  outputDir: z.string().min(3),
  genomePreset: z.literal('hg38')
});

export async function validateInput(input: AnalysisInput): Promise<void> {
  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    throw new UserFacingError({
      code: 'INVALID_INPUT',
      userMessage: 'Preencha todos os campos obrigatórios da análise.',
      technicalMessage: parsed.error.message
    });
  }

  const [r1Exists, r2Exists] = await Promise.all([fileExists(input.fastqR1), fileExists(input.fastqR2)]);
  if (!r1Exists || !r2Exists) {
    throw new UserFacingError({
      code: 'INVALID_INPUT',
      userMessage: 'Arquivos FASTQ não encontrados. Verifique os caminhos selecionados.',
      technicalMessage: `R1 exists=${r1Exists}, R2 exists=${r2Exists}`
    });
  }

  const validExt = ['.fastq', '.fq', '.gz'];
  const r1Ext = extname(input.fastqR1).toLowerCase();
  const r2Ext = extname(input.fastqR2).toLowerCase();
  if (!validExt.includes(r1Ext) || !validExt.includes(r2Ext)) {
    throw new UserFacingError({
      code: 'FASTQ_INVALID',
      userMessage: 'Formato de FASTQ inválido. Use .fastq, .fq ou versões comprimidas .gz.',
      technicalMessage: `r1Ext=${r1Ext}, r2Ext=${r2Ext}`,
      suggestion: 'Selecione arquivos FASTQ pareados válidos.'
    });
  }
}
