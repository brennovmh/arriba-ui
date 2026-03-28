import { spawn } from 'node:child_process';
import type { CommandAudit, LogEvent } from '../../shared/types';
import { isoNow } from './time';

export interface RunCommandOptions {
  tool: string;
  executable: string;
  args: string[];
  cwd: string;
  onLog: (entry: LogEvent) => void;
  source: LogEvent['source'];
  env?: NodeJS.ProcessEnv;
}

export interface RunCommandResult {
  exitCode: number;
  audit: CommandAudit;
}

export async function runCommand(options: RunCommandOptions): Promise<RunCommandResult> {
  const startedAt = isoNow();
  const command = [options.executable, ...options.args].join(' ');

  options.onLog({
    level: 'info',
    source: options.source,
    message: `Executando: ${command}`,
    timestamp: startedAt
  });

  return await new Promise((resolve, reject) => {
    const child = spawn(options.executable, options.args, {
      cwd: options.cwd,
      env: options.env,
      shell: false,
      windowsHide: true
    });

    const emitChunk = (level: LogEvent['level'], raw: Buffer): void => {
      const lines = raw
        .toString()
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean);

      for (const line of lines) {
        options.onLog({
          level,
          source: options.source,
          message: line,
          timestamp: isoNow()
        });
      }
    };

    child.stdout.on('data', (chunk: Buffer) => {
      emitChunk('info', chunk);
    });

    child.stderr.on('data', (chunk: Buffer) => {
      emitChunk('warn', chunk);
    });

    child.on('error', reject);

    child.on('close', (exitCode) => {
      const finishedAt = isoNow();
      resolve({
        exitCode: exitCode ?? 1,
        audit: {
          tool: options.tool,
          command,
          cwd: options.cwd,
          exitCode: exitCode ?? 1,
          startedAt,
          finishedAt
        }
      });
    });
  });
}
