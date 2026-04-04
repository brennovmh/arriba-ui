import { contextBridge, ipcRenderer } from 'electron';
import type { RendererApi } from '../shared/ipc';
import type {
  AnalysisInput,
  AnalysisResult,
  LogEvent,
  ProgressEvent,
  SetupAction,
  SetupActionOptions,
  SetupStatus
} from '../shared/types';

const api: RendererApi = {
  selectFastqFile: async () => await ipcRenderer.invoke('dialog:select-fastq'),
  selectOutputFolder: async () => await ipcRenderer.invoke('dialog:select-output'),
  selectReferencePackage: async () => await ipcRenderer.invoke('dialog:select-reference-package'),
  startAnalysis: async (input: AnalysisInput) => await ipcRenderer.invoke('analysis:start', input),
  getSetupStatus: async (): Promise<SetupStatus> => await ipcRenderer.invoke('setup:get-status'),
  runSetupAction: async (action: SetupAction, options?: SetupActionOptions) =>
    await ipcRenderer.invoke('setup:run-action', { action, options }),
  openPath: async (targetPath: string) => await ipcRenderer.invoke('analysis:open-path', targetPath),
  openUrl: async (url: string) => await ipcRenderer.invoke('shell:open-url', url),
  exportReport: async (result: AnalysisResult) => await ipcRenderer.invoke('analysis:export-report', result),
  onProgress: (handler: (event: ProgressEvent) => void) => {
    const wrapped = (_: unknown, payload: ProgressEvent) => handler(payload);
    ipcRenderer.on('analysis:progress', wrapped);
    return () => ipcRenderer.off('analysis:progress', wrapped);
  },
  onLog: (handler: (entry: LogEvent) => void) => {
    const wrapped = (_: unknown, payload: LogEvent) => handler(payload);
    ipcRenderer.on('analysis:log', wrapped);
    return () => ipcRenderer.off('analysis:log', wrapped);
  },
  onFinished: (handler: (result: AnalysisResult) => void) => {
    const wrapped = (_: unknown, payload: AnalysisResult) => handler(payload);
    ipcRenderer.on('analysis:finished', wrapped);
    return () => ipcRenderer.off('analysis:finished', wrapped);
  },
  onError: (handler: (error: { code: string; userMessage: string; technicalMessage?: string; suggestion?: string }) => void) => {
    const wrapped = (_: unknown, payload: { code: string; userMessage: string; technicalMessage?: string; suggestion?: string }) =>
      handler(payload);
    ipcRenderer.on('analysis:error', wrapped);
    return () => ipcRenderer.off('analysis:error', wrapped);
  }
};

contextBridge.exposeInMainWorld('arribaApi', api);
