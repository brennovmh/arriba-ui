import { promises as fs } from 'node:fs';
import { join } from 'node:path';
import type { ReferenceManifest, ReferencePackageMetadata } from '../../shared/types';
import { UserFacingError } from '../utils/errors';
import { fileExists } from '../utils/fsUtils';

export interface ResolvedReferencePackage {
  sourceDir: string;
  metadata: ReferencePackageMetadata;
}

export async function resolveReferencePackage(extractRoot: string, manifest: ReferenceManifest): Promise<ResolvedReferencePackage> {
  const candidates = [extractRoot];
  const children = await fs.readdir(extractRoot, { withFileTypes: true }).catch(() => []);

  for (const child of children) {
    if (child.isDirectory()) {
      candidates.push(join(extractRoot, child.name));
    }
  }

  for (const candidate of candidates) {
    const metadata = await readReferencePackageMetadata(candidate);
    if (!metadata) {
      continue;
    }

    validateReferencePackageMetadata(metadata, manifest);

    if (await hasAllArtifacts(candidate, manifest)) {
      return {
        sourceDir: candidate,
        metadata
      };
    }
  }

  throw new UserFacingError({
    code: 'REFERENCE_CORRUPT',
    userMessage: 'O pacote ZIP não contém a estrutura esperada das referências.',
    technicalMessage: `extractRoot=${extractRoot}`,
    suggestion: 'Monte o ZIP com reference-package.json e os caminhos declarados no manifesto antes de importar.'
  });
}

async function readReferencePackageMetadata(rootDir: string): Promise<ReferencePackageMetadata | null> {
  const metadataPath = join(rootDir, 'reference-package.json');
  if (!(await fileExists(metadataPath))) {
    return null;
  }

  const raw = await fs.readFile(metadataPath, 'utf-8');
  return JSON.parse(raw) as ReferencePackageMetadata;
}

function validateReferencePackageMetadata(metadata: ReferencePackageMetadata, manifest: ReferenceManifest): void {
  if (metadata.version !== manifest.version) {
    throw new UserFacingError({
      code: 'REFERENCE_CORRUPT',
      userMessage: 'O pacote de referências possui versão incompatível com o manifesto da aplicação.',
      technicalMessage: `expectedVersion=${manifest.version};gotVersion=${metadata.version}`,
      suggestion: 'Use o pacote ZIP oficial correspondente à versão configurada no aplicativo.'
    });
  }

  if (metadata.referenceSet !== manifest.referenceSet) {
    throw new UserFacingError({
      code: 'REFERENCE_CORRUPT',
      userMessage: 'O pacote de referências pertence a outro conjunto de referências.',
      technicalMessage: `expectedReferenceSet=${manifest.referenceSet};gotReferenceSet=${metadata.referenceSet}`,
      suggestion: 'Use um pacote compatível com o manifesto ativo.'
    });
  }

  if (metadata.genomePreset !== manifest.genomePreset) {
    throw new UserFacingError({
      code: 'REFERENCE_CORRUPT',
      userMessage: 'O pacote de referências foi gerado para outro preset genômico.',
      technicalMessage: `expectedGenomePreset=${manifest.genomePreset};gotGenomePreset=${metadata.genomePreset}`,
      suggestion: 'Importe o pacote ZIP correspondente ao preset configurado.'
    });
  }
}

async function hasAllArtifacts(rootDir: string, manifest: ReferenceManifest): Promise<boolean> {
  for (const artifact of manifest.artifacts) {
    if (!(await fileExists(join(rootDir, artifact.relativePath)))) {
      return false;
    }
  }

  return true;
}
