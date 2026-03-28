import { spawn } from 'node:child_process';

export interface ShellResult {
  code: number;
  stdout: string;
  stderr: string;
}

export async function runShell(executable: string, args: string[], timeoutMs = 180000): Promise<ShellResult> {
  return await new Promise((resolve, reject) => {
    let settled = false;
    const child = spawn(executable, args, {
      shell: false,
      windowsHide: true
    });

    let stdout = '';
    let stderr = '';

    const timer = setTimeout(() => {
      settled = true;
      child.kill('SIGTERM');
      reject(new Error(`Timeout running ${executable}`));
    }, timeoutMs);

    child.stdout.on('data', (chunk) => {
      stdout += chunk.toString();
    });

    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
    });

    child.on('error', (error) => {
      clearTimeout(timer);
      if (settled) {
        return;
      }

      settled = true;
      resolve({
        code: 127,
        stdout: stdout.trim(),
        stderr: error.message
      });
    });

    child.on('close', (code) => {
      clearTimeout(timer);
      if (settled) {
        return;
      }

      settled = true;
      resolve({
        code: code ?? 1,
        stdout: stdout.trim(),
        stderr: stderr.trim()
      });
    });
  });
}
