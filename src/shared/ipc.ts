import type {
  AnalysisInput,
  AnalysisResult,
  LogEvent,
  ProgressEvent,
  SetupAction,
  SetupActionResult,
  SetupStatus
} from './types';

export interface StartAnalysisResponse {
  accepted: boolean;
  message: string;
}

export interface RendererApi {
  selectFastqFile: () => Promise<string | null>;
  selectOutputFolder: () => Promise<string | null>;
  startAnalysis: (input: AnalysisInput) => Promise<StartAnalysisResponse>;
  getSetupStatus: () => Promise<SetupStatus>;
  runSetupAction: (action: SetupAction) => Promise<SetupActionResult>;
  openPath: (targetPath: string) => Promise<void>;
  openUrl: (url: string) => Promise<void>;
  exportReport: (result: AnalysisResult) => Promise<string>;
  onProgress: (handler: (event: ProgressEvent) => void) => () => void;
  onLog: (handler: (entry: LogEvent) => void) => () => void;
  onFinished: (handler: (result: AnalysisResult) => void) => () => void;
  onError: (handler: (error: { code: string; userMessage: string; technicalMessage?: string; suggestion?: string }) => void) => () => void;
}
