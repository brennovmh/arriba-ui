import { promises as fs } from 'node:fs';
import { join } from 'node:path';
import type { EngineConfig } from '../../shared/types';
import { fileExists } from '../utils/fsUtils';

interface RawAppConfig {
  engine: {
    repository: string;
    tag: string;
    platform: string;
    containerWorkspace: string;
  };
  reference: {
    manifest: string;
    minFreeSpaceGb: number;
  };
}

export interface AppConfig {
  engine: EngineConfig;
  reference: {
    manifest: string;
    minFreeSpaceGb: number;
  };
}

export async function loadAppConfig(): Promise<AppConfig> {
  const packaged = join(process.resourcesPath, 'config', 'app-config.json');
  const local = join(process.cwd(), 'config', 'app-config.json');
  const configPath = (await fileExists(packaged)) ? packaged : local;
  const raw = JSON.parse(await fs.readFile(configPath, 'utf-8')) as RawAppConfig;

  return {
    engine: {
      repository: raw.engine.repository,
      tag: raw.engine.tag,
      image: `${raw.engine.repository}:${raw.engine.tag}`,
      platform: raw.engine.platform,
      containerWorkspace: raw.engine.containerWorkspace
    },
    reference: raw.reference
  };
}
