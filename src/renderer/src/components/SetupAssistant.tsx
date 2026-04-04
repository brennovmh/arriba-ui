import type { SetupAction, SetupCheckResult, SetupStatus } from '../../../shared/types';
import { ACTION_LABELS, STATE_LABELS } from './setupShared';

interface Props {
  open: boolean;
  setupStatus: SetupStatus | null;
  setupBusyAction: SetupAction | null;
  onClose: () => void;
  onRunAction: (action: SetupAction) => Promise<void>;
}

export function SetupAssistant(props: Props): JSX.Element | null {
  const { open, setupStatus, setupBusyAction, onClose, onRunAction } = props;

  if (!open) {
    return null;
  }

  return (
    <div className="setup-overlay" role="dialog" aria-modal="true">
      <section className="setup-dialog">
        <div className="panel-head">
          <div>
            <p className="eyebrow">Primeira execução</p>
            <h2>Setup Assistant</h2>
          </div>
          <button onClick={onClose} disabled={setupBusyAction !== null}>
            Fechar
          </button>
        </div>

        <div className="setup-intro">
          <p className="muted">
            O aplicativo valida WSL2, Docker Desktop, imagem da engine e importa um pacote ZIP oficial de referências antes de
            liberar a análise principal.
          </p>
          <div className="assistant-summary">
            <span className={`chip chip-${setupStatus?.overall ?? 'not_detected'}`}>
              {setupStatus?.readyForAnalysis ? 'Pronto para análise' : 'Aguardando setup'}
            </span>
            <span className="muted">Última validação: {setupStatus?.lastValidatedAt ?? 'ainda não executada'}</span>
          </div>
          <div className="info-strip">
            <span>Sem terminal no fluxo normal.</span>
            <span>Instalação do Docker Desktop continua sendo manual.</span>
            <span>As referências devem ser importadas a partir de um pacote ZIP oficial.</span>
            <span>Algumas ações podem exigir privilégio administrativo e reinício do Windows.</span>
          </div>
        </div>

        <div className="checks-grid">
          {(setupStatus?.checks ?? []).map((check) => (
            <SetupCheckCard key={check.key} check={check} onAction={onRunAction} busyAction={setupBusyAction} />
          ))}
        </div>

        <div className="setup-actions">
          <button onClick={() => void onRunAction('revalidate-environment')} disabled={setupBusyAction !== null}>
            Revalidar ambiente
          </button>
          <button onClick={() => void onRunAction('recheck-wsl')} disabled={setupBusyAction !== null}>
            Verificar WSL novamente
          </button>
          <button onClick={() => void onRunAction('open-docker-download')} disabled={setupBusyAction !== null}>
            Abrir instalação do Docker Desktop
          </button>
          <button onClick={() => void onRunAction('pull-engine-image')} disabled={setupBusyAction !== null}>
            Baixar imagem da engine
          </button>
          <button onClick={() => void onRunAction('import-reference-package')} disabled={setupBusyAction !== null}>
            Importar pacote ZIP
          </button>
        </div>
      </section>
    </div>
  );
}

function SetupCheckCard(props: {
  check: SetupCheckResult;
  onAction: (action: SetupAction) => Promise<void>;
  busyAction: SetupAction | null;
}): JSX.Element {
  const { check, onAction, busyAction } = props;

  return (
    <div className={`check-card state-${check.state}`}>
      <div className="check-header">
        <b>{check.label}</b>
        <span className={`chip chip-${check.state}`}>{STATE_LABELS[check.state]}</span>
      </div>
      <p>{check.message}</p>
      {check.recommendedAction && <div className="muted">Ação sugerida: {ACTION_LABELS[check.recommendedAction]}</div>}
      {check.detail && <pre className="check-detail">{check.detail}</pre>}
      {check.recommendedAction && (
        <button onClick={() => void onAction(check.recommendedAction!)} disabled={busyAction !== null}>
          {busyAction === check.recommendedAction ? 'Executando...' : ACTION_LABELS[check.recommendedAction]}
        </button>
      )}
    </div>
  );
}
