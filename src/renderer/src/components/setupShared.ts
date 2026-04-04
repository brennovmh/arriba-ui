import type { HealthState, SetupAction, SetupCheckKey } from '../../../shared/types';

export const ACTION_LABELS: Record<SetupAction, string> = {
  'install-or-update-wsl': 'Instalar/Atualizar WSL',
  'recheck-wsl': 'Verificar WSL novamente',
  'open-docker-download': 'Abrir instalação do Docker Desktop',
  'revalidate-docker': 'Verificar Docker novamente',
  'pull-engine-image': 'Baixar imagem da engine',
  'import-reference-package': 'Importar pacote ZIP',
  'download-references': 'Baixar referências',
  'revalidate-environment': 'Revalidar ambiente'
};

export const STATE_LABELS: Record<HealthState, string> = {
  not_detected: 'Não detectado',
  detected: 'Detectado',
  needs_update: 'Precisa atualização',
  ready: 'Pronto',
  error: 'Erro',
  requires_user_action: 'Requer ação do usuário'
};

export const SUMMARY_KEYS: SetupCheckKey[] = ['wsl-distribution', 'docker-daemon', 'engine-image', 'references'];
