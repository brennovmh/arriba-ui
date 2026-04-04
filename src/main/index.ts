import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron';
import { promises as fs } from 'node:fs';
import { join } from 'node:path';
import type {
  AnalysisInput,
  AnalysisResult,
  AppError,
  LogEvent,
  ProgressEvent,
  SetupAction
} from '../shared/types';
import { loadAppConfig } from './config/appConfig';
import logger from './utils/logger';
import { UserFacingError } from './utils/errors';
import { ensureRuntimePaths } from './utils/runtimePaths';
import { ReferenceManager } from './services/referenceManager';
import { EnvironmentService } from './services/environmentService';
import { DockerRuntimeManager } from './services/dockerRuntimeManager';
import { PipelineRunner } from './services/pipelineRunner';

let mainWindow: BrowserWindow | null = null;
let isRunning = false;

let environmentService: EnvironmentService;
let pipelineRunner: PipelineRunner;

const emitProgress = (event: ProgressEvent): void => {
  mainWindow?.webContents.send('analysis:progress', event);
};

const emitLog = (entry: LogEvent): void => {
  logger.info(`[${entry.source}] ${entry.message}`);
  mainWindow?.webContents.send('analysis:log', entry);
};

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1360,
    height: 900,
    minWidth: 1100,
    minHeight: 760,
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });

  if (process.env.ELECTRON_RENDERER_URL) {
    mainWindow.loadURL(process.env.ELECTRON_RENDERER_URL);
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'));
  }
}

function normalizeError(error: unknown): AppError {
  if (error instanceof UserFacingError) {
    return error.details;
  }

  const e = error as Error;
  return {
    code: 'UNEXPECTED',
    userMessage: 'Falha inesperada na aplicação.',
    technicalMessage: e?.message ?? 'Unknown error',
    suggestion: 'Revalide o ambiente no Setup Assistant e tente novamente.'
  };
}

app.whenReady().then(async () => {
  createWindow();

  const appConfig = await loadAppConfig();
  const runtimePaths = await ensureRuntimePaths();
  const referenceManager = new ReferenceManager({
    runtimePaths,
    manifestName: appConfig.reference.manifest,
    minFreeSpaceGb: appConfig.reference.minFreeSpaceGb,
    onLog: emitLog
  });

  const dockerRuntimeManager = new DockerRuntimeManager({
    engine: appConfig.engine,
    onLog: emitLog
  });

  environmentService = new EnvironmentService({
    runtimePaths,
    referenceManager,
    dockerRuntimeManager,
    onLog: emitLog
  });

  pipelineRunner = new PipelineRunner({
    referenceManager,
    environmentService,
    dockerRuntimeManager
  });

  ipcMain.handle('dialog:select-fastq', async () => {
    const result = await dialog.showOpenDialog(mainWindow!, {
      title: 'Selecionar FASTQ',
      properties: ['openFile'],
      filters: [{ name: 'FASTQ', extensions: ['fastq', 'fq', 'gz'] }]
    });

    return result.canceled ? null : result.filePaths[0];
  });

  ipcMain.handle('dialog:select-output', async () => {
    const result = await dialog.showOpenDialog(mainWindow!, {
      title: 'Selecionar pasta de saída',
      properties: ['openDirectory', 'createDirectory']
    });

    return result.canceled ? null : result.filePaths[0];
  });

  ipcMain.handle('dialog:select-reference-package', async () => {
    const result = await dialog.showOpenDialog(mainWindow!, {
      title: 'Selecionar pacote ZIP de referências',
      properties: ['openFile'],
      filters: [{ name: 'ZIP', extensions: ['zip'] }]
    });

    return result.canceled ? null : result.filePaths[0];
  });

  ipcMain.handle('setup:get-status', async () => {
    return await environmentService.evaluate();
  });

  ipcMain.handle(
    'setup:run-action',
    async (_event, request: { action: SetupAction; options?: { packagePath?: string } } | SetupAction) => {
      const action = typeof request === 'string' ? request : request.action;
      const options = typeof request === 'string' ? undefined : request.options;
      const result = await environmentService.executeAction(action, options);

      if (action === 'open-docker-download') {
        await shell.openExternal('https://www.docker.com/products/docker-desktop/');
      }

      return result;
    }
  );

  ipcMain.handle('analysis:start', async (_event, input: AnalysisInput) => {
    if (isRunning) {
      return { accepted: false, message: 'Já existe uma análise em execução.' };
    }

    isRunning = true;

    setImmediate(async () => {
      try {
        const result = await pipelineRunner.run(input, {
          onProgress: emitProgress,
          onLog: emitLog
        });

        mainWindow?.webContents.send('analysis:finished', result);
      } catch (error) {
        logger.error(error);
        mainWindow?.webContents.send('analysis:error', normalizeError(error));
      } finally {
        isRunning = false;
      }
    });

    return { accepted: true, message: 'Análise iniciada.' };
  });

  ipcMain.handle('analysis:open-path', async (_event, targetPath: string) => {
    await shell.openPath(targetPath);
  });

  ipcMain.handle('shell:open-url', async (_event, url: string) => {
    await shell.openExternal(url);
  });

  ipcMain.handle('analysis:export-report', async (_event, result: AnalysisResult) => {
    const save = await dialog.showSaveDialog(mainWindow!, {
      title: 'Exportar relatório HTML',
      defaultPath: `${result.sampleName}_arriba_report.html`,
      filters: [{ name: 'HTML', extensions: ['html'] }]
    });

    if (save.canceled || !save.filePath) {
      return '';
    }

    const raw = await fs.readFile(result.reportPath, 'utf-8');
    await fs.writeFile(save.filePath, raw, 'utf-8');
    return save.filePath;
  });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
