import { dirname } from 'node:path';
import type { AnalysisInput, CommandAudit, EngineConfig, LogEvent, SetupCheckResult } from '../../shared/types';
import { UserFacingError } from '../utils/errors';
import { runCommand } from '../utils/commandRunner';
import { isoNow } from '../utils/time';
import type { ReferenceReady } from './referenceManager';
import { runShell } from './shellService';

export interface EngineExecutionResult {
  exitCode: number;
  audit: CommandAudit;
}

export interface DockerImageInspection {
  present: boolean;
  image: string;
  id?: string;
  created?: string;
  architecture?: string;
  version?: string;
}

interface HostMount {
  source: string;
  target: string;
  readonly?: boolean;
}

interface Options {
  engine: EngineConfig;
  onLog: (entry: LogEvent) => void;
}

export class DockerRuntimeManager {
  private readonly engine: EngineConfig;
  private readonly onLog: (entry: LogEvent) => void;

  constructor(options: Options) {
    this.engine = options.engine;
    this.onLog = options.onLog;
  }

  public get engineImage(): string {
    return this.engine.image;
  }

  public get engineTag(): string {
    return this.engine.tag;
  }

  public async getDockerVersion(): Promise<SetupCheckResult> {
    const version = await runShell('docker', ['--version']);
    if (version.code !== 0) {
      return {
        key: 'docker-cli',
        label: 'Docker CLI',
        state: 'not_detected',
        message: 'Comando docker não está disponível.',
        detail: version.stderr || version.stdout
      };
    }

    return {
      key: 'docker-cli',
      label: 'Docker CLI',
      state: 'detected',
      message: version.stdout || 'Docker CLI detectado.'
    };
  }

  public async getDockerInfo(): Promise<SetupCheckResult> {
    const info = await runShell('docker', ['info', '--format', '{{json .}}'], 120000);
    if (info.code !== 0) {
      return {
        key: 'docker-daemon',
        label: 'Docker daemon',
        state: 'requires_user_action',
        message: 'Docker Desktop foi detectado, mas a engine não respondeu.',
        detail: info.stderr || info.stdout,
        recommendedAction: 'revalidate-docker'
      };
    }

    return {
      key: 'docker-daemon',
      label: 'Docker daemon',
      state: 'ready',
      message: 'Docker daemon respondeu corretamente.',
      detail: info.stdout
    };
  }

  public async getLinuxEngineStatus(): Promise<SetupCheckResult> {
    const info = await runShell('docker', ['info', '--format', '{{.OSType}}|{{.ServerVersion}}']);
    if (info.code !== 0) {
      return {
        key: 'docker-linux-engine',
        label: 'Docker backend Linux',
        state: 'error',
        message: 'Falha ao validar backend Linux do Docker.',
        detail: info.stderr || info.stdout,
        recommendedAction: 'revalidate-docker'
      };
    }

    const [osType, version] = info.stdout.split('|');
    if (osType?.trim().toLowerCase() !== 'linux') {
      return {
        key: 'docker-linux-engine',
        label: 'Docker backend Linux',
        state: 'requires_user_action',
        message: 'Docker não está operando com Linux containers.',
        detail: info.stdout,
        recommendedAction: 'revalidate-docker'
      };
    }

    return {
      key: 'docker-linux-engine',
      label: 'Docker backend Linux',
      state: 'ready',
      message: `Backend Linux ativo (Docker ${version?.trim() || 'unknown'}).`
    };
  }

  public async inspectImage(): Promise<DockerImageInspection> {
    const inspect = await runShell('docker', [
      'image',
      'inspect',
      this.engine.image,
      '--format',
      '{{.Id}}|{{.Created}}|{{.Architecture}}|{{index .Config.Labels "org.opencontainers.image.version"}}'
    ]);

    if (inspect.code !== 0) {
      return {
        present: false,
        image: this.engine.image
      };
    }

    const [id, created, architecture, version] = inspect.stdout.split('|');
    return {
      present: true,
      image: this.engine.image,
      id,
      created,
      architecture,
      version
    };
  }

  public async getImageStatus(): Promise<SetupCheckResult> {
    const image = await this.inspectImage();
    if (!image.present) {
      return {
        key: 'engine-image',
        label: 'Imagem da engine',
        state: 'not_detected',
        message: `Imagem ${this.engine.image} não está presente localmente.`,
        recommendedAction: 'pull-engine-image'
      };
    }

    const versionNote = image.version?.trim() ? `\nversion=${image.version.trim()}` : '';
    return {
      key: 'engine-image',
      label: 'Imagem da engine',
      state: 'ready',
      message: `Imagem ${this.engine.image} pronta para uso.`,
      detail: `tag=${this.engine.tag}\nid=${image.id ?? 'unknown'}\narch=${image.architecture ?? 'unknown'}${versionNote}`
    };
  }

  public async pullImage(): Promise<void> {
    this.onLog({
      level: 'info',
      source: 'docker',
      message: `Baixando imagem ${this.engine.image}`,
      timestamp: isoNow()
    });

    const pull = await runShell('docker', ['pull', this.engine.image], 1_800_000);
    if (pull.code !== 0) {
      throw new UserFacingError({
        code: 'ENGINE_IMAGE_MISSING',
        userMessage: 'Falha ao baixar a imagem da engine Docker.',
        technicalMessage: pull.stderr || pull.stdout,
        suggestion: 'Verifique conectividade com o registry e se o Docker Desktop está funcional.'
      });
    }
  }

  public async ensureImagePresent(): Promise<void> {
    const inspection = await this.inspectImage();
    if (!inspection.present) {
      await this.pullImage();
    }
  }

  public async runPipeline(
    input: AnalysisInput,
    outputRoot: string,
    references: ReferenceReady,
    threads: number,
    extraArribaArgs: string[]
  ): Promise<EngineExecutionResult> {
    const argsFile = `${this.engine.containerWorkspace}/output/logs/arriba-extra-args.txt`;
    const runArgs = this.buildRunArgs(input, outputRoot, references, threads, argsFile);

    this.onLog({
      level: 'info',
      source: 'docker',
      message: `Preparando container ${this.engine.image}`,
      timestamp: isoNow()
    });

    if (extraArribaArgs.length > 0) {
      this.onLog({
        level: 'info',
        source: 'docker',
        message: `Argumentos extras do Arriba detectados: ${extraArribaArgs.join(' ')}`,
        timestamp: isoNow()
      });
    }

    const result = await runCommand({
      tool: 'docker-run-pipeline',
      executable: 'docker',
      args: runArgs,
      cwd: dirname(outputRoot),
      source: 'docker',
      onLog: this.onLog
    });

    return {
      exitCode: result.exitCode,
      audit: result.audit
    };
  }

  public buildRunArgs(
    input: AnalysisInput,
    outputRoot: string,
    references: ReferenceReady,
    threads: number,
    extraArgsFile: string
  ): string[] {
    const workspace = this.engine.containerWorkspace;
    const containerName = this.createContainerName(input.sampleName);
    const { mounts, inputR1Path, inputR2Path } = this.buildInputMounts(input.fastqR1, input.fastqR2, workspace);
    const runArgs = [
      'run',
      '--rm',
      '--platform',
      this.engine.platform,
      '--name',
      containerName
    ];

    for (const mount of [
      ...mounts,
      { source: outputRoot, target: `${workspace}/output` },
      { source: references.baseDir, target: `${workspace}/references`, readonly: true }
    ]) {
      runArgs.push('--mount', this.formatMount(mount));
    }

    runArgs.push(
      '-e',
      `SAMPLE_NAME=${input.sampleName}`,
      '-e',
      `THREADS=${threads}`,
      '-e',
      `REFERENCE_VERSION=${references.version}`,
      '-e',
      `INPUT_R1_PATH=${inputR1Path}`,
      '-e',
      `INPUT_R2_PATH=${inputR2Path}`,
      '-e',
      `REFERENCE_ROOT=${workspace}/references`,
      '-e',
      `ARRIBA_EXTRA_ARGS_FILE=${extraArgsFile}`,
      this.engine.image,
      '/opt/arriba-ui/run_pipeline.sh'
    );

    return runArgs;
  }

  private createContainerName(sampleName: string): string {
    return `arriba-ui-${sampleName.toLowerCase().replace(/[^a-z0-9-]/g, '-')}-${Date.now()}`.slice(0, 63);
  }

  private buildInputMounts(
    fastqR1: string,
    fastqR2: string,
    workspace: string
  ): { mounts: HostMount[]; inputR1Path: string; inputR2Path: string } {
    const r1Dir = this.getDirName(fastqR1);
    const r2Dir = this.getDirName(fastqR2);

    if (r1Dir === r2Dir) {
      return {
        mounts: [{ source: r1Dir, target: `${workspace}/input`, readonly: true }],
        inputR1Path: `${workspace}/input/${this.getFileName(fastqR1)}`,
        inputR2Path: `${workspace}/input/${this.getFileName(fastqR2)}`
      };
    }

    return {
      mounts: [
        { source: r1Dir, target: `${workspace}/input/r1`, readonly: true },
        { source: r2Dir, target: `${workspace}/input/r2`, readonly: true }
      ],
      inputR1Path: `${workspace}/input/r1/${this.getFileName(fastqR1)}`,
      inputR2Path: `${workspace}/input/r2/${this.getFileName(fastqR2)}`
    };
  }

  private formatMount(mount: HostMount): string {
    return `type=bind,source=${mount.source},target=${mount.target}${mount.readonly ? ',readonly' : ''}`;
  }

  private getDirName(filePath: string): string {
    const normalized = filePath.replace(/\\/g, '/');
    const slashIndex = normalized.lastIndexOf('/');
    if (slashIndex <= 0) {
      return dirname(filePath);
    }

    return filePath.slice(0, slashIndex).replace(/\//g, filePath.includes('\\') ? '\\' : '/');
  }

  private getFileName(filePath: string): string {
    const normalized = filePath.replace(/\\/g, '/');
    const slashIndex = normalized.lastIndexOf('/');
    return slashIndex >= 0 ? normalized.slice(slashIndex + 1) : filePath;
  }
}
