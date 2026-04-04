export type PipelineStep =
  | 'idle'
  | 'validation'
  | 'prepare-environment'
  | 'star-alignment'
  | 'arriba'
  | 'draw-fusions'
  | 'finalization'
  | 'done'
  | 'failed'
  | 'cancelled';

export type HealthState = 'not_detected' | 'detected' | 'needs_update' | 'ready' | 'error' | 'requires_user_action';

export type SetupCheckKey =
  | 'windows-version'
  | 'wsl-command'
  | 'wsl-installed'
  | 'wsl-updated'
  | 'wsl-distribution'
  | 'docker-desktop'
  | 'docker-cli'
  | 'docker-daemon'
  | 'docker-linux-engine'
  | 'engine-image'
  | 'references'
  | 'disk-space';

export interface SetupCheckResult {
  key: SetupCheckKey;
  label: string;
  state: HealthState;
  message: string;
  detail?: string;
  recommendedAction?: SetupAction;
}

export interface SetupStatus {
  overall: HealthState;
  readyForAnalysis: boolean;
  checks: SetupCheckResult[];
  needsReboot: boolean;
  lastValidatedAt: string;
}

export type SetupAction =
  | 'install-or-update-wsl'
  | 'recheck-wsl'
  | 'open-docker-download'
  | 'revalidate-docker'
  | 'pull-engine-image'
  | 'import-reference-package'
  | 'download-references'
  | 'revalidate-environment';

export interface SetupActionOptions {
  packagePath?: string;
}

export interface SetupActionResult {
  action: SetupAction;
  success: boolean;
  userMessage: string;
  technicalMessage?: string;
  requiresUserAction?: boolean;
  needsReboot?: boolean;
}

export interface AnalysisInput {
  sampleName: string;
  fastqR1: string;
  fastqR2: string;
  outputDir: string;
  genomePreset: 'hg38';
  advanced?: {
    threads?: number;
    extraArribaArgs?: string[];
  };
}

export interface FusionRow {
  gene1: string;
  gene2: string;
  breakpoint1: string;
  breakpoint2: string;
  confidence: string;
  readingFrame: string;
  splitReads1: number;
  splitReads2: number;
  discordantMates: number;
  raw: Record<string, string>;
}

export interface CommandAudit {
  tool: string;
  command: string;
  cwd: string;
  exitCode: number;
  startedAt: string;
  finishedAt: string;
}

export interface AnalysisResult {
  sampleName: string;
  startedAt: string;
  finishedAt: string;
  outputRoot: string;
  starDir: string;
  fusionFile: string;
  discardedFusionFile: string;
  figures: string[];
  fusionCount: number;
  fusions: FusionRow[];
  reportPath: string;
  status: 'success' | 'no-fusions';
  commandAudit: CommandAudit[];
}

export interface ProgressEvent {
  step: PipelineStep;
  progress: number;
  message: string;
  timestamp: string;
}

export interface LogEvent {
  level: 'info' | 'warn' | 'error';
  source:
    | 'system'
    | 'setup'
    | 'reference'
    | 'docker'
    | 'pipeline'
    | 'star'
    | 'arriba'
    | 'draw-fusions'
    | 'report';
  message: string;
  timestamp: string;
}

export interface AppError {
  code:
    | 'INVALID_INPUT'
    | 'FASTQ_INVALID'
    | 'INSUFFICIENT_DISK'
    | 'REFERENCE_CORRUPT'
    | 'WSL_MISSING'
    | 'WSL_OUTDATED'
    | 'DOCKER_DESKTOP_MISSING'
    | 'DOCKER_NOT_RUNNING'
    | 'DOCKER_ENGINE_UNAVAILABLE'
    | 'ENGINE_IMAGE_MISSING'
    | 'STAR_FAILED'
    | 'ARRIBA_FAILED'
    | 'DRAW_FUSIONS_FAILED'
    | 'UNEXPECTED';
  userMessage: string;
  technicalMessage?: string;
  suggestion?: string;
}

export interface RuntimePaths {
  root: string;
  referencesRoot: string;
  cacheRoot: string;
  logsRoot: string;
  runtimeRoot: string;
  reportsRoot: string;
}

export interface ReferenceStatus {
  installed: boolean;
  version?: string;
  baseDir: string;
  missingArtifacts: string[];
  distributionStatus: 'staged' | 'published';
  downloadAvailable: boolean;
  message?: string;
}

export interface EngineConfig {
  image: string;
  repository: string;
  tag: string;
  platform: string;
  containerWorkspace: string;
}

export interface ReferenceArtifactDefinition {
  name: string;
  label: string;
  relativePath: string;
  kind: 'file' | 'directory-archive';
  archiveType?: 'zip';
  sizeBytes?: number;
  download?: {
    url: string;
    sha256: string;
  };
}

export interface ReferenceManifest {
  schemaVersion: number;
  referenceSet: string;
  version: string;
  genomePreset: 'hg38';
  distribution: {
    status: 'staged' | 'published';
    channel: 'manual' | 'download';
    notes?: string;
  };
  requiredPaths: {
    starIndexDir: string;
    annotationGtf: string;
    genomeFasta: string;
    blacklist: string;
    knownFusions: string;
    proteinDomains: string;
  };
  artifacts: ReferenceArtifactDefinition[];
}

export interface ReferencePackageMetadata {
  version: string;
  referenceSet: string;
  genomePreset: 'hg38';
}
