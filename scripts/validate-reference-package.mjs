import { promises as fs } from 'node:fs';
import path from 'node:path';

const packageRootArg = process.argv[2];
const manifestPathArg = process.argv[3] ?? path.join(process.cwd(), 'resources', 'manifests', 'hg38-v1.json');

if (!packageRootArg) {
  console.error('Usage: node scripts/validate-reference-package.mjs <package-root> [manifest-path]');
  process.exit(1);
}

const packageRoot = path.resolve(packageRootArg);
const manifestPath = path.resolve(manifestPathArg);

const manifest = JSON.parse(await fs.readFile(manifestPath, 'utf-8'));
const metadataPath = path.join(packageRoot, 'reference-package.json');

await assertExists(packageRoot, 'Package root not found');
await assertExists(metadataPath, 'Missing reference-package.json');

const metadata = JSON.parse(await fs.readFile(metadataPath, 'utf-8'));

assertEqual(metadata.version, manifest.version, 'Metadata version mismatch');
assertEqual(metadata.referenceSet, manifest.referenceSet, 'Metadata referenceSet mismatch');
assertEqual(metadata.genomePreset, manifest.genomePreset, 'Metadata genomePreset mismatch');

for (const artifact of manifest.artifacts) {
  const target = path.join(packageRoot, artifact.relativePath);
  await assertExists(target, `Missing required artifact: ${artifact.label}`);

  const stat = await fs.stat(target);
  if (artifact.kind === 'directory-archive' && !stat.isDirectory()) {
    throw new Error(`Expected directory for artifact ${artifact.label}: ${target}`);
  }

  if (artifact.kind === 'file' && !stat.isFile()) {
    throw new Error(`Expected file for artifact ${artifact.label}: ${target}`);
  }
}

console.log(`Reference package is valid: ${packageRoot}`);

async function assertExists(targetPath, message) {
  try {
    await fs.access(targetPath);
  } catch {
    throw new Error(`${message}: ${targetPath}`);
  }
}

function assertEqual(actual, expected, message) {
  if (actual !== expected) {
    throw new Error(`${message}. expected=${expected} got=${actual}`);
  }
}
