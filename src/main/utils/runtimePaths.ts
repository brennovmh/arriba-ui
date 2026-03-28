import { app } from 'electron';
import { join } from 'node:path';
import type { RuntimePaths } from '../../shared/types';
import { ensureDir } from './fsUtils';

export async function ensureRuntimePaths(): Promise<RuntimePaths> {
  const root = join(app.getPath('localAppData'), 'ArribaUI');
  const paths: RuntimePaths = {
    root,
    referencesRoot: join(root, 'references'),
    cacheRoot: join(root, 'cache'),
    logsRoot: join(root, 'logs'),
    runtimeRoot: join(root, 'runtime'),
    reportsRoot: join(root, 'reports')
  };

  await Promise.all(Object.values(paths).map((path) => ensureDir(path)));
  return paths;
}
