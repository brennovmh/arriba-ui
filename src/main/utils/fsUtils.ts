import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { promises as fs } from 'node:fs';
import { dirname } from 'node:path';

export async function ensureDir(path: string): Promise<void> {
  await fs.mkdir(path, { recursive: true });
}

export async function fileExists(path: string): Promise<boolean> {
  try {
    await fs.access(path);
    return true;
  } catch {
    return false;
  }
}

export async function ensureParentDir(path: string): Promise<void> {
  await ensureDir(dirname(path));
}

export async function removeDir(path: string): Promise<void> {
  await fs.rm(path, { recursive: true, force: true });
}

export async function sha256File(path: string): Promise<string> {
  return await new Promise((resolve, reject) => {
    const hash = createHash('sha256');
    const stream = createReadStream(path);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('error', reject);
    stream.on('end', () => resolve(hash.digest('hex')));
  });
}

export async function getFreeBytes(path: string): Promise<number> {
  const stat = await fs.statfs(path);
  return stat.bavail * stat.bsize;
}
