import { createWriteStream, promises as fs } from 'node:fs';
import { join } from 'node:path';
import { get } from 'node:https';
import type { LogEvent, ReferenceArtifactDefinition, ReferenceManifest, ReferenceStatus, RuntimePaths } from '../../shared/types';
import { UserFacingError } from '../utils/errors';
import { ensureDir, ensureParentDir, fileExists, getFreeBytes, sha256File } from '../utils/fsUtils';
import { isoNow } from '../utils/time';

export interface ReferenceReady {
  version: string;
  baseDir: string;
  starIndexDir: string;
  annotationGtf: string;
  genomeFasta: string;
  blacklist: string;
  knownFusions: string;
  proteinDomains: string;
}

interface Options {
  runtimePaths: RuntimePaths;
  manifestName: string;
  minFreeSpaceGb: number;
  onLog: (entry: LogEvent) => void;
}

export class ReferenceManager {
  private readonly runtimePaths: RuntimePaths;
  private readonly manifestName: string;
  private readonly minFreeSpaceBytes: number;
  private readonly onLog: (entry: LogEvent) => void;

  constructor(options: Options) {
    this.runtimePaths = options.runtimePaths;
    this.manifestName = options.manifestName;
    this.minFreeSpaceBytes = options.minFreeSpaceGb * 1024 * 1024 * 1024;
    this.onLog = options.onLog;
  }

  public async getStatus(): Promise<ReferenceStatus> {
    const manifest = await this.loadManifest();
    const baseDir = this.getBaseDir(manifest);
    const missingArtifacts = await this.findMissingArtifacts(manifest, baseDir);
    const downloadAvailable = manifest.distribution.channel === 'download';

    return {
      installed: missingArtifacts.length === 0,
      version: manifest.version,
      baseDir,
      missingArtifacts,
      distributionStatus: manifest.distribution.status,
      downloadAvailable,
      message: this.describeStatus(manifest, missingArtifacts)
    };
  }

  public async ensureReady(): Promise<ReferenceReady> {
    const manifest = await this.loadManifest();
    const baseDir = this.getBaseDir(manifest);

    await ensureDir(baseDir);

    const missingArtifacts = await this.findMissingArtifacts(manifest, baseDir);
    if (missingArtifacts.length > 0) {
      if (manifest.distribution.channel !== 'download') {
        throw new UserFacingError({
          code: 'REFERENCE_CORRUPT',
          userMessage: 'As referências obrigatórias ainda não estão disponíveis localmente.',
          technicalMessage: `missingArtifacts=${missingArtifacts.join(', ')}`,
          suggestion: 'Conclua o staging manual das referências ou publique um manifesto com downloads válidos.'
        });
      }

      if (manifest.distribution.status !== 'published') {
        throw new UserFacingError({
          code: 'REFERENCE_CORRUPT',
          userMessage: 'O manifesto de referências está estruturado, mas ainda não foi publicado.',
          technicalMessage: manifest.distribution.notes ?? 'distribution.status=staged',
          suggestion: 'Publique os artefatos finais ou copie manualmente as referências para o diretório local esperado.'
        });
      }

      await this.downloadMissingArtifacts(manifest, baseDir, missingArtifacts);
    }

    await fs.writeFile(
      join(baseDir, 'reference-installation.json'),
      JSON.stringify(
        {
          version: manifest.version,
          referenceSet: manifest.referenceSet,
          distribution: manifest.distribution,
          installedAt: isoNow()
        },
        null,
        2
      ),
      'utf-8'
    );

    return this.resolveReady(manifest, baseDir);
  }

  public async getManifest(): Promise<ReferenceManifest> {
    return await this.loadManifest();
  }

  private async downloadMissingArtifacts(
    manifest: ReferenceManifest,
    baseDir: string,
    missingLabels: string[]
  ): Promise<void> {
    const freeBytes = await getFreeBytes(this.runtimePaths.referencesRoot);
    if (freeBytes < this.minFreeSpaceBytes) {
      throw new UserFacingError({
        code: 'INSUFFICIENT_DISK',
        userMessage: 'Espaço em disco insuficiente para instalar as referências.',
        technicalMessage: `freeBytes=${freeBytes}`,
        suggestion: 'Libere espaço local antes de continuar.'
      });
    }

    const missingArtifacts = manifest.artifacts.filter((artifact) => missingLabels.includes(artifact.label));
    for (const artifact of missingArtifacts) {
      await this.ensureArtifact(baseDir, artifact);
    }
  }

  private async ensureArtifact(baseDir: string, artifact: ReferenceArtifactDefinition): Promise<void> {
    if (await this.artifactIsReady(baseDir, artifact)) {
      this.log('info', `Referência pronta: ${artifact.label}`);
      return;
    }

    if (!artifact.download?.url || !artifact.download.sha256) {
      throw new UserFacingError({
        code: 'REFERENCE_CORRUPT',
        userMessage: `O artefato ${artifact.label} não possui metadados de download válidos.`,
        technicalMessage: `artifact=${artifact.name}`,
        suggestion: 'Atualize o manifesto com URL e checksum SHA-256 ou faça staging manual do diretório de referências.'
      });
    }

    const cacheFile = join(this.runtimePaths.cacheRoot, 'references', `${artifact.name}.${artifact.archiveType ?? 'bin'}`);
    await ensureParentDir(cacheFile);

    this.log('info', `Baixando referência: ${artifact.label}`);
    await this.downloadFile(artifact.download.url, cacheFile);

    const digest = await sha256File(cacheFile);
    if (digest !== artifact.download.sha256) {
      throw new UserFacingError({
        code: 'REFERENCE_CORRUPT',
        userMessage: `Checksum inválido para ${artifact.label}.`,
        technicalMessage: `expected=${artifact.download.sha256}, got=${digest}`,
        suggestion: 'Baixe novamente os artefatos ou atualize o manifesto.'
      });
    }

    await this.installArtifact(baseDir, artifact, cacheFile);
  }

  private async installArtifact(baseDir: string, artifact: ReferenceArtifactDefinition, cacheFile: string): Promise<void> {
    const targetPath = join(baseDir, artifact.relativePath);

    if (artifact.kind === 'file') {
      await ensureParentDir(targetPath);
      await fs.copyFile(cacheFile, targetPath);
      return;
    }

    if (artifact.kind === 'directory-archive' && artifact.archiveType === 'zip') {
      await ensureDir(targetPath);
      const { runShell } = await import('./shellService');
      const unzip = await runShell(
        'powershell.exe',
        ['-NoProfile', '-Command', `Expand-Archive -Path "${cacheFile}" -DestinationPath "${targetPath}" -Force`],
        900000
      );

      if (unzip.code !== 0) {
        throw new UserFacingError({
          code: 'REFERENCE_CORRUPT',
          userMessage: `Falha ao descompactar ${artifact.label}.`,
          technicalMessage: unzip.stderr || unzip.stdout,
          suggestion: 'Remova o cache local e tente novamente.'
        });
      }
      return;
    }

    throw new UserFacingError({
      code: 'REFERENCE_CORRUPT',
      userMessage: `Formato de artefato não suportado: ${artifact.label}.`,
      technicalMessage: `kind=${artifact.kind};archiveType=${artifact.archiveType ?? 'n/a'}`
    });
  }

  private async findMissingArtifacts(manifest: ReferenceManifest, baseDir: string): Promise<string[]> {
    const missingArtifacts: string[] = [];
    for (const artifact of manifest.artifacts) {
      if (!(await this.artifactIsReady(baseDir, artifact))) {
        missingArtifacts.push(artifact.label);
      }
    }

    return missingArtifacts;
  }

  private async artifactIsReady(baseDir: string, artifact: ReferenceArtifactDefinition): Promise<boolean> {
    const targetPath = join(baseDir, artifact.relativePath);
    if (!(await fileExists(targetPath))) {
      return false;
    }

    if (artifact.kind === 'directory-archive') {
      const entries = await fs.readdir(targetPath).catch(() => []);
      return entries.length > 0;
    }

    return true;
  }

  private resolveReady(manifest: ReferenceManifest, baseDir: string): ReferenceReady {
    return {
      version: manifest.version,
      baseDir,
      starIndexDir: join(baseDir, manifest.requiredPaths.starIndexDir),
      annotationGtf: join(baseDir, manifest.requiredPaths.annotationGtf),
      genomeFasta: join(baseDir, manifest.requiredPaths.genomeFasta),
      blacklist: join(baseDir, manifest.requiredPaths.blacklist),
      knownFusions: join(baseDir, manifest.requiredPaths.knownFusions),
      proteinDomains: join(baseDir, manifest.requiredPaths.proteinDomains)
    };
  }

  private describeStatus(manifest: ReferenceManifest, missingArtifacts: string[]): string | undefined {
    if (missingArtifacts.length === 0) {
      return `Referências prontas (${manifest.version}).`;
    }

    if (manifest.distribution.channel === 'manual') {
      return (
        manifest.distribution.notes ??
        'As referências devem ser copiadas manualmente para %LOCALAPPDATA%\\ArribaUI\\references\\<version>.'
      );
    }

    if (manifest.distribution.status !== 'published') {
      return manifest.distribution.notes ?? 'Manifesto preparado, porém ainda sem publicação dos artefatos.';
    }

    return `Faltam artefatos: ${missingArtifacts.join(', ')}`;
  }

  private getBaseDir(manifest: ReferenceManifest): string {
    return join(this.runtimePaths.referencesRoot, manifest.version);
  }

  private async loadManifest(): Promise<ReferenceManifest> {
    const packaged = join(process.resourcesPath, 'manifests', this.manifestName);
    const local = join(process.cwd(), 'resources', 'manifests', this.manifestName);
    const manifestPath = (await fileExists(packaged)) ? packaged : local;
    const raw = await fs.readFile(manifestPath, 'utf-8');
    return JSON.parse(raw) as ReferenceManifest;
  }

  private async downloadFile(url: string, target: string): Promise<void> {
    await new Promise<void>((resolve, reject) => {
      const request = (nextUrl: string, redirectCount = 0): void => {
        const stream = createWriteStream(target);

        get(nextUrl, (response) => {
          if (
            (response.statusCode ?? 500) >= 300 &&
            (response.statusCode ?? 500) < 400 &&
            response.headers.location &&
            redirectCount < 5
          ) {
            stream.close();
            request(response.headers.location, redirectCount + 1);
            return;
          }

          if ((response.statusCode ?? 500) >= 400) {
            stream.close();
            reject(new Error(`HTTP ${response.statusCode}`));
            return;
          }

          response.pipe(stream);
          stream.on('finish', () => {
            stream.close();
            resolve();
          });
        }).on('error', (error) => {
          stream.close();
          reject(error);
        });
      };

      request(url);
    });
  }

  private log(level: LogEvent['level'], message: string): void {
    this.onLog({
      level,
      source: 'reference',
      message,
      timestamp: isoNow()
    });
  }
}
