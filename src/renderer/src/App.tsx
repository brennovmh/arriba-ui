import { useEffect, useState } from 'react';
import type { AnalysisResult, LogEvent, ProgressEvent, SetupAction } from '../../shared/types';
import { EnvironmentStatusPanel } from './components/EnvironmentStatusPanel';
import { SetupAssistant } from './components/SetupAssistant';

const STEP_LABELS: Record<string, string> = {
  validation: 'Validação de entradas',
  'prepare-environment': 'Preparação do ambiente',
  'star-alignment': 'Alinhamento STAR',
  arriba: 'Detecção Arriba',
  'draw-fusions': 'Geração draw_fusions.R',
  finalization: 'Finalização',
  done: 'Concluído',
  failed: 'Falhou',
  idle: 'Aguardando'
};

export function App(): JSX.Element {
  const [setupStatus, setSetupStatus] = useState<Awaited<ReturnType<typeof window.arribaApi.getSetupStatus>> | null>(null);
  const [setupBusyAction, setSetupBusyAction] = useState<SetupAction | null>(null);
  const [setupAssistantOpen, setSetupAssistantOpen] = useState(true);

  const [sampleName, setSampleName] = useState('Sample_001');
  const [fastqR1, setFastqR1] = useState('');
  const [fastqR2, setFastqR2] = useState('');
  const [outputDir, setOutputDir] = useState('');
  const [threads, setThreads] = useState('8');
  const [extraArribaArgs, setExtraArribaArgs] = useState('');

  const [progress, setProgress] = useState<ProgressEvent | null>(null);
  const [logs, setLogs] = useState<LogEvent[]>([]);
  const [running, setRunning] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [result, setResult] = useState<AnalysisResult | null>(null);

  useEffect(() => {
    void refreshSetupStatus();

    const offProgress = window.arribaApi.onProgress((event) => {
      setProgress(event);
      if (event.step === 'done' || event.step === 'failed') {
        setRunning(false);
      }
    });

    const offLogs = window.arribaApi.onLog((entry) => {
      setLogs((prev) => [entry, ...prev].slice(0, 2500));
    });

    const offFinish = window.arribaApi.onFinished((analysisResult) => {
      setResult(analysisResult);
      setRunning(false);
      setErrorMessage('');
    });

    const offError = window.arribaApi.onError((err) => {
      setErrorMessage(`${err.userMessage}${err.suggestion ? ` Sugestão: ${err.suggestion}` : ''}`);
      setRunning(false);
    });

    return () => {
      offProgress();
      offLogs();
      offFinish();
      offError();
    };
  }, []);

  const refreshSetupStatus = async (): Promise<void> => {
    const status = await window.arribaApi.getSetupStatus();
    setSetupStatus(status);
    if (status.readyForAnalysis) {
      setSetupAssistantOpen(false);
    }
  };

  const runSetupAction = async (action: SetupAction): Promise<void> => {
    let options: { packagePath?: string } | undefined;

    if (action === 'import-reference-package') {
      const packagePath = await window.arribaApi.selectReferencePackage();
      if (!packagePath) {
        return;
      }

      options = { packagePath };
    }

    setSetupBusyAction(action);
    const response = await window.arribaApi.runSetupAction(action, options);

    setLogs((prev) => {
      const next: LogEvent[] = [
        {
          level: response.success ? 'info' : 'error',
          source: 'setup',
          timestamp: new Date().toISOString(),
          message: response.userMessage
        }
      ];

      if (response.technicalMessage) {
        next.push({
          level: response.success ? 'info' : 'warn',
          source: 'setup',
          timestamp: new Date().toISOString(),
          message: response.technicalMessage
        });
      }

      return [...next, ...prev];
    });

    setSetupBusyAction(null);
    await refreshSetupStatus();
  };

  const pickFastqR1 = async (): Promise<void> => {
    const file = await window.arribaApi.selectFastqFile();
    if (file) {
      setFastqR1(file);
    }
  };

  const pickFastqR2 = async (): Promise<void> => {
    const file = await window.arribaApi.selectFastqFile();
    if (file) {
      setFastqR2(file);
    }
  };

  const pickOutput = async (): Promise<void> => {
    const dir = await window.arribaApi.selectOutputFolder();
    if (dir) {
      setOutputDir(dir);
    }
  };

  const startAnalysis = async (): Promise<void> => {
    setErrorMessage('');
    setResult(null);
    setRunning(true);

    const response = await window.arribaApi.startAnalysis({
      sampleName,
      fastqR1,
      fastqR2,
      outputDir,
      genomePreset: 'hg38',
      advanced: {
        threads: Number.parseInt(threads, 10) || 8,
        extraArribaArgs: extraArribaArgs
          .split(/\r?\n/)
          .map((entry) => entry.trim())
          .filter(Boolean)
      }
    });

    if (!response.accepted) {
      setRunning(false);
      setErrorMessage(response.message);
    }
  };

  const canStart = Boolean(setupStatus?.readyForAnalysis && sampleName && fastqR1 && fastqR2 && outputDir && !running);

  return (
    <div className="page">
      <header className="hero">
        <div>
          <p className="eyebrow">Arriba UI for Windows</p>
          <h1>GUI Windows, engine Linux local em Docker Desktop + WSL2</h1>
          <p className="hero-copy">
            A interface permanece em Electron + React + TypeScript. O pipeline bioinformático roda em container Linux, com setup
            guiado antes da primeira análise.
          </p>
        </div>
        <div className="hero-actions">
          <span className={`badge ${setupStatus?.readyForAnalysis ? 'ok' : 'warn'}`}>
            {setupStatus?.readyForAnalysis ? 'Ambiente pronto' : 'Setup pendente'}
          </span>
          <button className="primary" onClick={() => setSetupAssistantOpen(true)}>
            Abrir Setup Assistant
          </button>
        </div>
      </header>

      <EnvironmentStatusPanel
        setupStatus={setupStatus}
        setupBusyAction={setupBusyAction}
        onRunAction={runSetupAction}
        onOpenAssistant={() => setSetupAssistantOpen(true)}
      />

      <section className={`panel form-panel ${setupStatus?.readyForAnalysis ? '' : 'disabled'}`}>
        <div className="panel-head">
          <h2>Análise de Fusões</h2>
          {!setupStatus?.readyForAnalysis && <span className="inline-note">Bloqueado até o ambiente ficar pronto</span>}
        </div>
        <div className="grid">
          <label>
            Nome da amostra
            <input value={sampleName} onChange={(event) => setSampleName(event.target.value)} />
          </label>
          <label>
            FASTQ R1
            <div className="path-input">
              <input value={fastqR1} readOnly placeholder="Selecione FASTQ R1" />
              <button onClick={pickFastqR1} disabled={!setupStatus?.readyForAnalysis}>
                Selecionar R1
              </button>
            </div>
          </label>
          <label>
            FASTQ R2
            <div className="path-input">
              <input value={fastqR2} readOnly placeholder="Selecione FASTQ R2" />
              <button onClick={pickFastqR2} disabled={!setupStatus?.readyForAnalysis}>
                Selecionar R2
              </button>
            </div>
          </label>
          <label>
            Pasta de saída
            <div className="path-input">
              <input value={outputDir} readOnly placeholder="Selecione a pasta de saída" />
              <button onClick={pickOutput} disabled={!setupStatus?.readyForAnalysis}>
                Selecionar pasta
              </button>
            </div>
          </label>
          <label>
            Threads
            <input value={threads} onChange={(event) => setThreads(event.target.value)} inputMode="numeric" />
          </label>
          <label className="full-span">
            Argumentos extras do Arriba
            <textarea
              value={extraArribaArgs}
              onChange={(event) => setExtraArribaArgs(event.target.value)}
              placeholder={'Um argumento por linha\nExemplo: -c high'}
              rows={4}
            />
          </label>
        </div>

        <div className="actions">
          <button className="primary" onClick={startAnalysis} disabled={!canStart}>
            {running ? 'Análise em execução...' : 'Iniciar análise'}
          </button>
          {result && (
            <>
              <button onClick={() => window.arribaApi.openPath(result.outputRoot)}>Abrir resultados</button>
              <button onClick={() => window.arribaApi.exportReport(result)}>Exportar relatório</button>
            </>
          )}
        </div>

        {errorMessage && <div className="error-box">{errorMessage}</div>}
      </section>

      <section className="panel progress-panel">
        <h2>Execução</h2>
        <div className="bar-wrap">
          <div className="bar" style={{ width: `${progress?.progress ?? 0}%` }} />
        </div>
        <div className="progress-meta">
          <span>{STEP_LABELS[progress?.step ?? 'idle'] ?? progress?.step ?? 'Aguardando'}</span>
          <span>{progress?.message ?? 'Sem execução ativa'}</span>
          <span>{progress?.progress ?? 0}%</span>
        </div>
        {setupStatus?.lastValidatedAt && (
          <div className="muted validation-stamp">Ambiente validado em {setupStatus.lastValidatedAt}</div>
        )}
      </section>

      <section className="panel log-panel">
        <div className="panel-head">
          <h2>Logs em tempo real</h2>
          <button onClick={() => setLogs([])}>Limpar</button>
        </div>
        <div className="logs">
          {logs.length === 0 && <div className="muted">Sem logs ainda.</div>}
          {logs.map((entry, index) => (
            <pre key={`${entry.timestamp}-${index}`} className={`log ${entry.level}`}>
              [{entry.timestamp}] [{entry.source}] {entry.message}
            </pre>
          ))}
        </div>
      </section>

      <section className="panel result-panel">
        <h2>Resultados</h2>
        {!result && <div className="muted">Nenhuma análise concluída.</div>}
        {result && (
          <>
            <div className="summary-grid">
              <div>
                <b>Amostra</b>
                <p>{result.sampleName}</p>
              </div>
              <div>
                <b>Fusões detectadas</b>
                <p>{result.fusionCount}</p>
              </div>
              <div>
                <b>Status</b>
                <p>{result.status === 'success' ? 'Fusões detectadas' : 'Nenhuma fusão detectada'}</p>
              </div>
              <div>
                <b>Diretório de saída</b>
                <p>{result.outputRoot}</p>
              </div>
            </div>

            <table>
              <thead>
                <tr>
                  <th>Gene 1</th>
                  <th>Gene 2</th>
                  <th>Breakpoint 1</th>
                  <th>Breakpoint 2</th>
                  <th>Confiança</th>
                </tr>
              </thead>
              <tbody>
                {result.fusions.length === 0 && (
                  <tr>
                    <td colSpan={5}>Nenhuma fusão detectada.</td>
                  </tr>
                )}
                {result.fusions.slice(0, 20).map((fusion, index) => (
                  <tr key={`${fusion.gene1}-${fusion.gene2}-${index}`}>
                    <td>{fusion.gene1}</td>
                    <td>{fusion.gene2}</td>
                    <td>{fusion.breakpoint1}</td>
                    <td>{fusion.breakpoint2}</td>
                    <td>{fusion.confidence}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div className="figure-grid">
              {result.figures
                .filter((path) => path.toLowerCase().endsWith('.png'))
                .slice(0, 8)
                .map((path) => (
                  <figure key={path} className="figure-card">
                    <img src={`file://${path.replace(/\\/g, '/')}`} alt={path} />
                    <figcaption>{path}</figcaption>
                  </figure>
                ))}
            </div>
          </>
        )}
      </section>

      <SetupAssistant
        open={setupAssistantOpen}
        setupStatus={setupStatus}
        setupBusyAction={setupBusyAction}
        onClose={() => setSetupAssistantOpen(false)}
        onRunAction={runSetupAction}
      />
    </div>
  );
}
