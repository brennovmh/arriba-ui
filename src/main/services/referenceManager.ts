import { createWriteStream, promises as fs } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { get } from 'node:https';
import type { LogEvent, ReferenceArtifactDefinition, ReferenceManifest, ReferenceStatus, RuntimePaths } from '../../shared/types';
import { UserFacingError } from '../utils/errors';
import { ensureDir, ensureParentDir, fileExists, getFreeBytes, removeDir, sha256File } from '../utils/fsUtils';
import { isoNow } from '../utils/time';
import { resolveReferencePackage } from './referencePackageValidator';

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

    await this.writeInstallationMetadata(manifest, baseDir);

    return this.resolveReady(manifest, baseDir);
  }

  public async prepareForSetup(): Promise<{
    mode: 'downloaded' | 'staged';
    baseDir: string;
    message: string;
  }> {
    const manifest = await this.loadManifest();
    const baseDir = this.getBaseDir(manifest);
    await ensureDir(baseDir);

    if (manifest.distribution.channel === 'download' && manifest.distribution.status === 'published') {
      await this.ensureReady();
      return {
        mode: 'downloaded',
        baseDir,
        message: `Referências ${manifest.version} instaladas em ${baseDir}.`
      };
    }

    await this.writeManualStagingGuide(manifest, baseDir);
    return {
      mode: 'staged',
      baseDir,
      message:
        manifest.distribution.notes ??
        `Diretório de referências preparado em ${baseDir}. Copie os artefatos versionados para liberar a análise.`
    };
  }

  public async importReferencePackage(packagePath: string): Promise<{
    baseDir: string;
    message: string;
    version: string;
  }> {
    const manifest = await this.loadManifest();
    const baseDir = this.getBaseDir(manifest);
    const extractRoot = await fs.mkdtemp(join(tmpdir(), `arriba-ui-reference-import-${manifest.version}-`));

    try {
      await ensureDir(baseDir);
      await this.extractZip(packagePath, extractRoot);

      const { sourceDir } = await resolveReferencePackage(extractRoot, manifest);
      for (const artifact of manifest.artifacts) {
        const sourcePath = join(sourceDir, artifact.relativePath);
        const targetPath = join(baseDir, artifact.relativePath);

        if (!(await fileExists(sourcePath))) {
          throw new UserFacingError({
            code: 'REFERENCE_CORRUPT',
            userMessage: `O pacote não contém ${artifact.label}.`,
            technicalMessage: `missingPath=${sourcePath}`,
            suggestion: 'Baixe novamente o pacote oficial de referências.'
          });
        }

        await ensureParentDir(targetPath);
        if (artifact.kind === 'directory-archive') {
          await removeDir(targetPath);
          await fs.cp(sourcePath, targetPath, { recursive: true });
        } else {
          await fs.copyFile(sourcePath, targetPath);
        }
      }

      const missingArtifacts = await this.findMissingArtifacts(manifest, baseDir);
      if (missingArtifacts.length > 0) {
        throw new UserFacingError({
          code: 'REFERENCE_CORRUPT',
          userMessage: 'A importação foi concluída, mas a estrutura final das referências está incompleta.',
          technicalMessage: `missingArtifacts=${missingArtifacts.join(', ')}`,
          suggestion: 'Revise o pacote importado e tente novamente.'
        });
      }

      await this.writeInstallationMetadata(manifest, baseDir);

      return {
        baseDir,
        version: manifest.version,
        message: `Pacote ${manifest.version} importado com sucesso para ${baseDir}.`
      };
    } finally {
      await removeDir(extractRoot);
    }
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

  private async writeInstallationMetadata(manifest: ReferenceManifest, baseDir: string): Promise<void> {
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
  }

  private async extractZip(packagePath: string, extractRoot: string): Promise<void> {
    this.log('info', `Importando pacote de referências: ${packagePath}`);
    const { runShell } = await import('./shellService');
    const unzip = await runShell(
      'powershell.exe',
      ['-NoProfile', '-Command', `Expand-Archive -Path "${packagePath}" -DestinationPath "${extractRoot}" -Force`],
      900000
    );

    if (unzip.code !== 0) {
      throw new UserFacingError({
        code: 'REFERENCE_CORRUPT',
        userMessage: 'Falha ao extrair o pacote de referências.',
        technicalMessage: unzip.stderr || unzip.stdout,
        suggestion: 'Confirme se o arquivo ZIP é válido e tente novamente.'
      });
    }
  }

  private async writeManualStagingGuide(manifest: ReferenceManifest, baseDir: string): Promise<void> {
    const requiredTargets = manifest.artifacts.map((artifact) => join(baseDir, artifact.relativePath));
    const guide = [
      '# Arriba UI References',
      '',
      `Version: ${manifest.version}`,
      `Reference set: ${manifest.referenceSet}`,
      '',
      'Expected ZIP package root:',
      '- reference-package.json',
      '- references/hg38/star/',
      '- references/hg38/annotation.gtf',
      '- references/hg38/genome.fa',
      '- references/hg38/blacklist.tsv.gz',
      '- references/hg38/known_fusions.tsv.gz',
      '- references/hg38/protein_domains.gff3',
      '',
      'This directory is mounted into the Linux engine container.',
      'Copy the required versioned artifacts to the exact paths below before running the analysis:',
      '',
      ...requiredTargets.map((target) => `- ${target}`),
      '',
      'Expected container mount:',
      '- Host: %LOCALAPPDATA%\\ArribaUI\\references\\<version>',
      '- Container: /data/references',
      '',
      `Distribution status: ${manifest.distribution.status}`,
      `Distribution channel: ${manifest.distribution.channel}`,
      '',
      manifest.distribution.notes ?? 'No extra notes.'
    ].join('\n');

    await fs.writeFile(join(baseDir, 'STAGING_INSTRUCTIONS.txt'), guide, 'utf-8');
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
