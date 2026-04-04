import { mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { describe, expect, it } from 'vitest';
import type { ReferenceManifest } from '../src/shared/types';
import { resolveReferencePackage } from '../src/main/services/referencePackageValidator';

const manifest: ReferenceManifest = {
  schemaVersion: 2,
  referenceSet: 'arriba-hg38',
  version: '2026.03-hg38-v1',
  genomePreset: 'hg38',
  distribution: {
    status: 'staged',
    channel: 'manual'
  },
  requiredPaths: {
    starIndexDir: 'references/hg38/star',
    annotationGtf: 'references/hg38/annotation.gtf',
    genomeFasta: 'references/hg38/genome.fa',
    blacklist: 'references/hg38/blacklist.tsv.gz',
    knownFusions: 'references/hg38/known_fusions.tsv.gz',
    proteinDomains: 'references/hg38/protein_domains.gff3'
  },
  artifacts: [
    { name: 'star_index', label: 'STAR genome index', relativePath: 'references/hg38/star', kind: 'directory-archive', archiveType: 'zip' },
    { name: 'annotation_gtf', label: 'Gene annotation GTF', relativePath: 'references/hg38/annotation.gtf', kind: 'file' },
    { name: 'assembly_fasta', label: 'Genome FASTA', relativePath: 'references/hg38/genome.fa', kind: 'file' },
    { name: 'arriba_blacklist', label: 'Arriba blacklist', relativePath: 'references/hg38/blacklist.tsv.gz', kind: 'file' },
    { name: 'arriba_known_fusions', label: 'Arriba known fusions', relativePath: 'references/hg38/known_fusions.tsv.gz', kind: 'file' },
    { name: 'arriba_protein_domains', label: 'Protein domains annotation', relativePath: 'references/hg38/protein_domains.gff3', kind: 'file' }
  ]
};

describe('referencePackageValidator', () => {
  it('resolve pacote com metadata e estrutura válidas', async () => {
    const root = await createPackageRoot();
    const result = await resolveReferencePackage(root, manifest);

    expect(result.sourceDir).toBe(root);
    expect(result.metadata.version).toBe(manifest.version);
  });

  it('rejeita pacote com versão incompatível', async () => {
    const root = await createPackageRoot({
      version: '2026.04-hg38-v1'
    });

    await expect(resolveReferencePackage(root, manifest)).rejects.toMatchObject({
      details: {
        code: 'REFERENCE_CORRUPT'
      }
    });
  });

  it('rejeita pacote sem reference-package.json', async () => {
    const root = await createPackageRoot(undefined, false);

    await expect(resolveReferencePackage(root, manifest)).rejects.toMatchObject({
      details: {
        code: 'REFERENCE_CORRUPT'
      }
    });
  });
});

async function createPackageRoot(
  metadataOverride?: Partial<{ version: string; referenceSet: string; genomePreset: 'hg38' }>,
  withMetadata = true
): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), 'arriba-ui-refpkg-'));
  await mkdir(join(root, 'references/hg38/star'), { recursive: true });

  if (withMetadata) {
    await writeFile(
      join(root, 'reference-package.json'),
      JSON.stringify(
        {
          version: metadataOverride?.version ?? manifest.version,
          referenceSet: metadataOverride?.referenceSet ?? manifest.referenceSet,
          genomePreset: metadataOverride?.genomePreset ?? manifest.genomePreset
        },
        null,
        2
      ),
      'utf-8'
    );
  }

  await writeFile(join(root, 'references/hg38/star', 'Genome'), 'x', 'utf-8');
  await writeFile(join(root, 'references/hg38/annotation.gtf'), 'x', 'utf-8');
  await writeFile(join(root, 'references/hg38/genome.fa'), 'x', 'utf-8');
  await writeFile(join(root, 'references/hg38/blacklist.tsv.gz'), 'x', 'utf-8');
  await writeFile(join(root, 'references/hg38/known_fusions.tsv.gz'), 'x', 'utf-8');
  await writeFile(join(root, 'references/hg38/protein_domains.gff3'), 'x', 'utf-8');

  return root;
}
