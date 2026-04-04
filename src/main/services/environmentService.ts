import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type {
  LogEvent,
  RuntimePaths,
  SetupAction,
  SetupActionOptions,
  SetupActionResult,
  SetupCheckResult,
  SetupStatus
} from '../../shared/types';
import { getFreeBytes } from '../utils/fsUtils';
import { isoNow } from '../utils/time';
import { DockerRuntimeManager } from './dockerRuntimeManager';
import { ReferenceManager } from './referenceManager';
import { runShell } from './shellService';

interface Options {
  runtimePaths: RuntimePaths;
  referenceManager: ReferenceManager;
  dockerRuntimeManager: DockerRuntimeManager;
  onLog: (entry: LogEvent) => void;
}

export class EnvironmentService {
  private readonly runtimePaths: RuntimePaths;
  private readonly referenceManager: ReferenceManager;
  private readonly dockerRuntimeManager: DockerRuntimeManager;
  private readonly onLog: (entry: LogEvent) => void;

  constructor(options: Options) {
    this.runtimePaths = options.runtimePaths;
    this.referenceManager = options.referenceManager;
    this.dockerRuntimeManager = options.dockerRuntimeManager;
    this.onLog = options.onLog;
  }

  public async evaluate(): Promise<SetupStatus> {
    const checks: SetupCheckResult[] = [];
    let needsReboot = false;

    const windows = await this.checkWindowsCompatibility();
    checks.push(windows);

    const wslCommand = await this.checkWSLCommand();
    checks.push(wslCommand);

    const wslInstalled =
      wslCommand.state === 'ready'
        ? await this.checkWSLInstalled()
        : this.notDetected('wsl-installed', 'WSL instalado', 'WSL não está disponível no sistema.', 'install-or-update-wsl');
    checks.push(wslInstalled);

    const wslUpdated =
      wslInstalled.state === 'ready'
        ? await this.checkWSLUpdated()
        : this.notDetected(
            'wsl-updated',
            'WSL atualizado',
            'Não foi possível validar atualização do WSL.',
            'install-or-update-wsl'
          );
    checks.push(wslUpdated);
    if (wslUpdated.state === 'needs_update' || wslUpdated.state === 'requires_user_action') {
      needsReboot = true;
    }

    const distro =
      wslInstalled.state === 'ready'
        ? await this.checkWSLDistribution()
        : this.notDetected(
            'wsl-distribution',
            'Distribuição Linux funcional',
            'Nenhuma distribuição Linux funcional foi detectada.',
            'install-or-update-wsl'
          );
    checks.push(distro);

    const dockerDesktop = await this.checkDockerDesktopInstalled();
    checks.push(dockerDesktop);

    const dockerCli = await this.dockerRuntimeManager.getDockerVersion();
    checks.push(dockerCli);

    const dockerDaemon =
      dockerCli.state === 'ready'
        ? await this.dockerRuntimeManager.getDockerInfo()
        : this.notDetected('docker-daemon', 'Docker daemon', 'Docker CLI indisponível.', 'open-docker-download');
    checks.push(dockerDaemon);

    const dockerLinux =
      dockerDaemon.state === 'ready'
        ? await this.dockerRuntimeManager.getLinuxEngineStatus()
        : this.notDetected('docker-linux-engine', 'Docker backend Linux', 'Docker daemon não está pronto.', 'revalidate-docker');
    checks.push(dockerLinux);

    const engineImage =
      dockerLinux.state === 'ready'
        ? await this.dockerRuntimeManager.getImageStatus()
        : this.notDetected('engine-image', 'Imagem da engine', 'O backend Linux do Docker ainda não está pronto.', 'pull-engine-image');
    checks.push(engineImage);

    const references = await this.checkReferences();
    checks.push(references);

    const diskSpace = await this.checkDiskSpace();
    checks.push(diskSpace);

    const hasError = checks.some((check) => check.state === 'error');
    const hasPending = checks.some((check) => ['not_detected', 'needs_update', 'requires_user_action'].includes(check.state));

    return {
      overall: hasError ? 'error' : hasPending ? 'requires_user_action' : 'ready',
      readyForAnalysis: checks.every((check) => check.state === 'ready'),
      checks,
      needsReboot,
      lastValidatedAt: isoNow()
    };
  }

  public async executeAction(action: SetupAction, options?: SetupActionOptions): Promise<SetupActionResult> {
    this.onLog({
      level: 'info',
      source: 'setup',
      message: `Ação de setup: ${action}`,
      timestamp: isoNow()
    });

    try {
      switch (action) {
        case 'install-or-update-wsl': {
          const result = await runShell('powershell.exe', [
            '-NoProfile',
            '-Command',
            'Start-Process powershell -Verb RunAs -ArgumentList "wsl --install; wsl --update"'
          ]);

          return {
            action,
            success: result.code === 0,
            userMessage:
              result.code === 0
                ? 'A instalação ou atualização do WSL foi iniciada em uma janela elevada. Pode ser necessário reiniciar o Windows.'
                : 'Não foi possível iniciar a instalação do WSL automaticamente.',
            technicalMessage: result.stderr || result.stdout,
            requiresUserAction: true,
            needsReboot: true
          };
        }
        case 'recheck-wsl': {
          const result = await runShell('wsl', ['--status']);
          return {
            action,
            success: result.code === 0,
            userMessage: result.code === 0 ? 'WSL respondeu corretamente.' : 'WSL ainda não está pronto.',
            technicalMessage: result.stderr || result.stdout,
            requiresUserAction: result.code !== 0
          };
        }
        case 'open-docker-download':
          return {
            action,
            success: true,
            userMessage: 'A página oficial do Docker Desktop será aberta no navegador.',
            requiresUserAction: true
          };
        case 'revalidate-docker': {
          const check = await this.dockerRuntimeManager.getDockerInfo();
          return {
            action,
            success: check.state === 'ready',
            userMessage: check.message,
            technicalMessage: check.detail,
            requiresUserAction: check.state !== 'ready'
          };
        }
        case 'pull-engine-image':
          await this.dockerRuntimeManager.ensureImagePresent();
          return {
            action,
            success: true,
            userMessage: `Imagem ${this.dockerRuntimeManager.engineImage} pronta para uso.`
          };
        case 'import-reference-package': {
          if (!options?.packagePath) {
            return {
              action,
              success: false,
              userMessage: 'Nenhum pacote de referências foi selecionado.',
              requiresUserAction: true
            };
          }

          const imported = await this.referenceManager.importReferencePackage(options.packagePath);
          return {
            action,
            success: true,
            userMessage: `Referências ${imported.version} instaladas com sucesso.`,
            technicalMessage: imported.message
          };
        }
        case 'download-references':
          {
            const prepared = await this.referenceManager.prepareForSetup();
            return {
              action,
              success: prepared.mode === 'downloaded',
              userMessage:
                prepared.mode === 'downloaded'
                  ? 'Referências instaladas e validadas.'
                  : 'Diretório de referências preparado. Ainda é necessário copiar os artefatos versionados.',
              technicalMessage: prepared.message,
              requiresUserAction: prepared.mode !== 'downloaded'
            };
          }
        case 'revalidate-environment':
          await this.evaluate();
          return {
            action,
            success: true,
            userMessage: 'Validação do ambiente concluída.'
          };
      }
    } catch (error) {
      const e = error as Error;
      return {
        action,
        success: false,
        userMessage: 'A ação solicitada falhou.',
        technicalMessage: e.message,
        requiresUserAction: true
      };
    }
  }

  private async checkWindowsCompatibility(): Promise<SetupCheckResult> {
    if (process.platform !== 'win32') {
      return {
        key: 'windows-version',
        label: 'Windows 10/11',
        state: 'error',
        message: 'Esta aplicação foi desenhada para Windows 10/11.',
        detail: `platform=${process.platform}`
      };
    }

    return {
      key: 'windows-version',
      label: 'Windows 10/11',
      state: 'ready',
      message: 'Sistema operacional compatível.'
    };
  }

  private async checkWSLCommand(): Promise<SetupCheckResult> {
    const result = await runShell('wsl', ['--status']);
    if (result.code === 127 || /not recognized|não é reconhecido/i.test(`${result.stderr} ${result.stdout}`)) {
      return this.notDetected('wsl-command', 'Comando WSL', 'O comando wsl não foi encontrado.', 'install-or-update-wsl');
    }

    return {
      key: 'wsl-command',
      label: 'Comando WSL',
      state: 'detected',
      message: 'Comando wsl detectado.',
      detail: result.stdout || result.stderr
    };
  }

  private async checkWSLInstalled(): Promise<SetupCheckResult> {
    const result = await runShell('wsl', ['--status']);
    if (result.code !== 0) {
      return this.notDetected('wsl-installed', 'WSL instalado', 'WSL não está instalado ou está desabilitado.', 'install-or-update-wsl');
    }

    return {
      key: 'wsl-installed',
      label: 'WSL instalado',
      state: 'detected',
      message: 'WSL instalado.',
      detail: result.stdout
    };
  }

  private async checkWSLUpdated(): Promise<SetupCheckResult> {
    const version = await runShell('wsl', ['--version']);
    if (version.code !== 0) {
      return {
        key: 'wsl-updated',
        label: 'WSL atualizado',
        state: 'needs_update',
        message: 'Não foi possível confirmar a versão do WSL. Atualização pode ser necessária.',
        detail: version.stderr || version.stdout,
        recommendedAction: 'install-or-update-wsl'
      };
    }

    return {
      key: 'wsl-updated',
      label: 'WSL atualizado',
      state: 'ready',
      message: 'WSL responde com versão válida.',
      detail: version.stdout
    };
  }

  private async checkWSLDistribution(): Promise<SetupCheckResult> {
    const list = await runShell('wsl', ['-l', '-q']);
    const distros = list.stdout
      .split(/\r?\n/)
      .map((entry) => entry.trim())
      .filter(Boolean);

    if (list.code !== 0 || distros.length === 0) {
      return {
        key: 'wsl-distribution',
        label: 'Distribuição Linux funcional',
        state: 'requires_user_action',
        message: 'Nenhuma distribuição Linux funcional foi encontrada no WSL.',
        detail: list.stderr || list.stdout,
        recommendedAction: 'install-or-update-wsl'
      };
    }

    const probe = await runShell('wsl', ['-e', 'sh', '-lc', 'echo ARRIBA_UI_WSL_OK']);
    if (probe.code !== 0 || !probe.stdout.includes('ARRIBA_UI_WSL_OK')) {
      return {
        key: 'wsl-distribution',
        label: 'Distribuição Linux funcional',
        state: 'requires_user_action',
        message: 'Existe uma distribuição WSL, mas ela não respondeu corretamente.',
        detail: probe.stderr || probe.stdout,
        recommendedAction: 'recheck-wsl'
      };
    }

    return {
      key: 'wsl-distribution',
      label: 'Distribuição Linux funcional',
      state: 'ready',
      message: `Distribuições detectadas: ${distros.join(', ')}`
    };
  }

  private async checkDockerDesktopInstalled(): Promise<SetupCheckResult> {
    const candidates = [
      join('C:\\Program Files\\Docker\\Docker', 'Docker Desktop.exe'),
      join('C:\\Program Files\\Docker', 'Docker', 'Docker Desktop.exe'),
      join('C:\\Users', process.env.USERNAME ?? '', 'AppData', 'Local', 'Programs', 'Docker', 'Docker Desktop.exe')
    ];

    if (!candidates.some((candidate) => existsSync(candidate))) {
      return this.notDetected(
        'docker-desktop',
        'Docker Desktop',
        'Docker Desktop não foi localizado.',
        'open-docker-download'
      );
    }

    return {
      key: 'docker-desktop',
      label: 'Docker Desktop',
      state: 'detected',
      message: 'Docker Desktop detectado.'
    };
  }

  private async checkReferences(): Promise<SetupCheckResult> {
    const status = await this.referenceManager.getStatus();

    if (status.installed) {
      return {
        key: 'references',
        label: 'Referências locais',
        state: 'ready',
        message: `Referências prontas (${status.version}).`,
        detail: status.baseDir
      };
    }

    if (!status.downloadAvailable) {
      return {
        key: 'references',
        label: 'Referências locais',
        state: 'requires_user_action',
        message: 'Importe o pacote ZIP oficial de referências para liberar a análise.',
        detail: status.baseDir,
        recommendedAction: 'import-reference-package'
      };
    }

    if (status.distributionStatus !== 'published') {
      return {
        key: 'references',
        label: 'Referências locais',
        state: 'requires_user_action',
        message: status.message ?? 'Manifesto de referências ainda não foi publicado.',
        recommendedAction: 'download-references',
        detail: status.baseDir
      };
    }

    return {
      key: 'references',
      label: 'Referências locais',
      state: 'not_detected',
      message: `Faltam artefatos: ${status.missingArtifacts.join(', ')}`,
      recommendedAction: 'download-references',
      detail: status.baseDir
    };
  }

  private async checkDiskSpace(): Promise<SetupCheckResult> {
    const freeBytes = await getFreeBytes(this.runtimePaths.root);
    const freeGb = Math.floor(freeBytes / (1024 * 1024 * 1024));

    if (freeGb < 30) {
      return {
        key: 'disk-space',
        label: 'Espaço em disco',
        state: 'requires_user_action',
        message: `Espaço local baixo: ${freeGb} GB livres. Recomendado >= 30 GB.`
      };
    }

    return {
      key: 'disk-space',
      label: 'Espaço em disco',
      state: 'ready',
      message: `Espaço local suficiente: ${freeGb} GB livres.`
    };
  }

  private notDetected(
    key: SetupCheckResult['key'],
    label: string,
    message: string,
    recommendedAction?: SetupAction
  ): SetupCheckResult {
    return {
      key,
      label,
      state: 'not_detected',
      message,
      recommendedAction
    };
  }
}
