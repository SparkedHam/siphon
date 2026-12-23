// Reads the system clipboard with whatever the platform ships. No dependency, and a quiet
// empty string when nothing works (a server over SSH has no clipboard to read).

import { execFile } from 'node:child_process';

function candidates(): [string, string[]][] {
  if (process.platform === 'darwin') return [['pbpaste', []]];
  if (process.platform === 'win32') return [['powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', 'Get-Clipboard -Raw']]];
  return [
    ['wl-paste', ['--no-newline']],
    ['xclip', ['-selection', 'clipboard', '-o']],
    ['xsel', ['--clipboard', '--output']],
    // Windows Subsystem for Linux.
    ['powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', 'Get-Clipboard -Raw']],
  ];
}

function run(file: string, args: string[]): Promise<string | null> {
  return new Promise((resolve) => {
    execFile(file, args, { timeout: 2000, maxBuffer: 1024 * 1024, windowsHide: true }, (error, stdout) => resolve(error ? null : String(stdout)));
  });
}

export async function readClipboard(): Promise<string> {
  for (const [file, args] of candidates()) {
    const text = await run(file, args);
    if (text != null) return text;
  }
  return '';
}
