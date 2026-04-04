import type { SetupAction, SetupCheckResult, SetupStatus } from '../../../shared/types';
import { STATE_LABELS, SUMMARY_KEYS } from './setupShared';

interface Props {
  setupStatus: SetupStatus | null;
  setupBusyAction: SetupAction | null;
  onRunAction: (action: SetupAction) => Promise<void>;
  onOpenAssistant: () => void;
}

export function EnvironmentStatusPanel(props: Props): JSX.Element {
  const { setupStatus, setupBusyAction, onRunAction, onOpenAssistant } = props;
  const checksMap = new Map((setupStatus?.checks ?? []).map((check) => [check.key, check]));
  const summaryChecks = SUMMARY_KEYS.map((key) => checksMap.get(key)).filter(Boolean) as SetupCheckResult[];
  const blockingChecks = (setupStatus?.checks ?? []).filter((check) => check.state !== 'ready');

  const summary = setupStatus?.readyForAnalysis
    ? 'Ambiente pronto. A análise principal pode ser executada sem usar terminal.'
    : 'A preparação do ambiente ainda exige ações guiadas. Conclua WSL2, Docker Desktop, imagem da engine e importação das referências antes da análise.';

  return (
    <section className="panel summary-panel">
      <div className="panel-head">
        <div>
          <h2>Status do Ambiente</h2>
          <p className="muted">{summary}</p>
        </div>
        <div className="header-actions">
          <button onClick={onOpenAssistant}>Abrir Setup Assistant</button>
          <button onClick={() => void onRunAction('revalidate-environment')} disabled={setupBusyAction !== null}>
            Revalidar
          </button>
        </div>
      </div>

      <div className="status-grid">
        {summaryChecks.map((check) => (
          <article key={check.key} className={`environment-tile state-${check.state}`}>
            <span className={`chip chip-${check.state}`}>{STATE_LABELS[check.state]}</span>
            <strong>{check.label}</strong>
            <p>{check.message}</p>
            {check.recommendedAction && (
              <button onClick={() => void onRunAction(check.recommendedAction!)} disabled={setupBusyAction !== null}>
                {setupBusyAction === check.recommendedAction ? 'Executando...' : 'Resolver agora'}
              </button>
            )}
          </article>
        ))}
      </div>

      {blockingChecks.length > 0 && (
        <div className="action-list">
          {blockingChecks.slice(0, 4).map((check) => (
            <div key={check.key} className="action-row">
              <div>
                <strong>{check.label}</strong>
                <p className="muted">{check.message}</p>
              </div>
              {check.recommendedAction && (
                <button onClick={() => void onRunAction(check.recommendedAction)} disabled={setupBusyAction !== null}>
                  {setupBusyAction === check.recommendedAction ? 'Executando...' : 'Ação sugerida'}
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {setupStatus?.needsReboot && (
        <div className="warn-box">
          O Windows pode precisar ser reiniciado para concluir WSL2 ou o backend Linux do Docker.
        </div>
      )}
    </section>
  );
}
