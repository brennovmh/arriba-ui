import { promises as fs } from 'node:fs';
import { join } from 'node:path';
import type { AnalysisInput, AnalysisResult, CommandAudit, LogEvent, ProgressEvent } from '../../shared/types';
import { UserFacingError } from '../utils/errors';
import { ensureDir } from '../utils/fsUtils';
import { isoNow } from '../utils/time';
import { validateInput } from './inputValidator';
import { DockerRuntimeManager } from './dockerRuntimeManager';
import { EnvironmentService } from './environmentService';
import { ReferenceManager } from './referenceManager';
import { generateHtmlReport } from './reportGenerator';
import { collectFusionFigures, parseFusionTsv } from './resultParser';

interface RunCallbacks {
  onProgress: (event: ProgressEvent) => void;
  onLog: (entry: LogEvent) => void;
}

interface Options {
  referenceManager: ReferenceManager;
  environmentService: EnvironmentService;
  dockerRuntimeManager: DockerRuntimeManager;
}

export class PipelineRunner {
  private readonly referenceManager: ReferenceManager;
  private readonly environmentService: EnvironmentService;
  private readonly dockerRuntimeManager: DockerRuntimeManager;

  constructor(options: Options) {
    this.referenceManager = options.referenceManager;
    this.environmentService = options.environmentService;
    this.dockerRuntimeManager = options.dockerRuntimeManager;
  }

  public async run(input: AnalysisInput, callbacks: RunCallbacks): Promise<AnalysisResult> {
    const startedAt = isoNow();
    const commandAudit: CommandAudit[] = [];

    const progress = (step: ProgressEvent['step'], pct: number, message: string): void => {
      callbacks.onProgress({ step, progress: pct, message, timestamp: isoNow() });
    };

    try {
      progress('validation', 5, 'Validando entradas');
      await validateInput(input);

      progress('prepare-environment', 12, 'Validando ambiente Docker Desktop + WSL2');
      const setup = await this.environmentService.evaluate();
      if (!setup.readyForAnalysis) {
        throw new UserFacingError({
          code: 'DOCKER_ENGINE_UNAVAILABLE',
          userMessage: 'Ambiente ainda não está pronto para análise. Execute o Setup Assistant.',
          technicalMessage: JSON.stringify(setup.checks.filter((c) => c.state !== 'ready')),
          suggestion: 'Abra o Setup Assistant, conclua as ações pendentes e revalide.'
        });
      }

      progress('prepare-environment', 20, 'Validando referências locais');
      const references = await this.referenceManager.ensureReady();
      callbacks.onLog({
        level: 'info',
        source: 'pipeline',
        message: `Referências prontas em ${references.baseDir}`,
        timestamp: isoNow()
      });
      callbacks.onLog({
        level: 'info',
        source: 'pipeline',
        message: `Engine Docker selecionada: ${this.dockerRuntimeManager.engineImage}`,
        timestamp: isoNow()
      });

      const runRoot = join(input.outputDir, `${input.sampleName}_${new Date().toISOString().replace(/[:.]/g, '-')}`);
      const starDir = join(runRoot, 'star');
      const arribaDir = join(runRoot, 'arriba');
      const figuresDir = join(runRoot, 'figures');
      const logsDir = join(runRoot, 'logs');

      await Promise.all([ensureDir(runRoot), ensureDir(starDir), ensureDir(arribaDir), ensureDir(figuresDir), ensureDir(logsDir)]);
      await fs.writeFile(join(logsDir, 'arriba-extra-args.txt'), (input.advanced?.extraArribaArgs ?? []).join('\n'), 'utf-8');
      await fs.writeFile(
        join(logsDir, 'run-context.json'),
        JSON.stringify(
          {
            sampleName: input.sampleName,
            fastqR1: input.fastqR1,
            fastqR2: input.fastqR2,
            outputDir: input.outputDir,
            engineImage: this.dockerRuntimeManager.engineImage,
            referenceVersion: references.version,
            referenceDir: references.baseDir,
            threads: input.advanced?.threads ?? 8
          },
          null,
          2
        ),
        'utf-8'
      );

      progress('star-alignment', 35, 'Executando STAR (container Linux)');
      const dockerResult = await this.dockerRuntimeManager.runPipeline(
        input,
        runRoot,
        references,
        input.advanced?.threads ?? 8,
        input.advanced?.extraArribaArgs ?? []
      );
      commandAudit.push(dockerResult.audit);

      if (dockerResult.exitCode !== 0) {
        throw new UserFacingError({
          code: 'STAR_FAILED',
          userMessage: 'Falha no pipeline da engine Docker (STAR/Arriba).',
          technicalMessage: `dockerExitCode=${dockerResult.exitCode}`,
          suggestion: 'Consulte os logs da execução e revalide Docker, imagem e referências no Setup Assistant.'
        });
      }

      progress('arriba', 70, 'Coletando resultados do Arriba');

      const fusionFile = join(arribaDir, 'fusions.tsv');
      const discardedFusionFile = join(arribaDir, 'fusions.discarded.tsv');
      const fusions = await parseFusionTsv(fusionFile);

      if (fusions.length > 0) {
        progress('draw-fusions', 82, 'Coletando figuras de draw_fusions.R');
      } else {
        callbacks.onLog({
          level: 'info',
          source: 'draw-fusions',
          message: 'Nenhuma fusão detectada; etapa draw_fusions encerrada sem erro.',
          timestamp: isoNow()
        });
      }

      const figures = await collectFusionFigures(figuresDir);

      progress('finalization', 93, 'Gerando relatório HTML');

      const baseResult: AnalysisResult = {
        sampleName: input.sampleName,
        startedAt,
        finishedAt: isoNow(),
        outputRoot: runRoot,
        starDir,
        fusionFile,
        discardedFusionFile,
        figures,
        fusionCount: fusions.length,
        fusions,
        reportPath: '',
        status: fusions.length > 0 ? 'success' : 'no-fusions',
        commandAudit
      };

      baseResult.reportPath = await generateHtmlReport(input, baseResult);
      await fs.writeFile(join(logsDir, 'command-audit.json'), JSON.stringify(commandAudit, null, 2), 'utf-8');

      progress('done', 100, 'Análise concluída');
      return baseResult;
    } catch (error) {
      progress('failed', 100, 'Análise encerrada com erro');
      throw error;
    }
  }
}
