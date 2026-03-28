import { promises as fs } from 'node:fs';
import { basename, join } from 'node:path';
import type { FusionRow } from '../../shared/types';
import { fileExists } from '../utils/fsUtils';

export async function parseFusionTsv(path: string): Promise<FusionRow[]> {
  if (!(await fileExists(path))) {
    return [];
  }

  const raw = await fs.readFile(path, 'utf-8');
  const lines = raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith('#'));

  if (lines.length <= 1) {
    return [];
  }

  const header = lines[0].split('\t');
  return lines.slice(1).map((line) => {
    const cols = line.split('\t');
    const row = Object.fromEntries(header.map((h, idx) => [h, cols[idx] ?? '']));

    return {
      gene1: row.gene1 ?? '-',
      gene2: row.gene2 ?? '-',
      breakpoint1: row.breakpoint1 ?? '-',
      breakpoint2: row.breakpoint2 ?? '-',
      confidence: row.confidence ?? '-',
      readingFrame: row.reading_frame ?? '-',
      splitReads1: Number(row.split_reads1 ?? 0),
      splitReads2: Number(row.split_reads2 ?? 0),
      discordantMates: Number(row.discordant_mates ?? 0),
      raw: row
    };
  });
}

export async function collectFusionFigures(figuresDir: string): Promise<string[]> {
  if (!(await fileExists(figuresDir))) {
    return [];
  }

  const entries = await fs.readdir(figuresDir);
  return entries
    .filter((entry) => entry.endsWith('.pdf') || entry.endsWith('.png'))
    .map((entry) => join(figuresDir, basename(entry)));
}

export async function parseDiscardedFusions(path: string): Promise<FusionRow[]> {
  return await parseFusionTsv(path);
}
