// Command-line arguments for the terminal UI. Pure, so it can be tested without a terminal.

import { extractUrls } from '../core/format';

export type ParsedArgs = { kind: 'run'; urls: string[] } | { kind: 'help' } | { kind: 'version' } | { kind: 'error'; message: string };

export function parseArgs(argv: string[]): ParsedArgs {
  const urls: string[] = [];
  let positionalOnly = false;
  for (const arg of argv) {
    if (!positionalOnly && arg === '--') {
      positionalOnly = true;
      continue;
    }
    if (!positionalOnly && arg.startsWith('-') && arg !== '-') {
      if (arg === '--help' || arg === '-h') return { kind: 'help' };
      if (arg === '--version' || arg === '-v' || arg === '-V') return { kind: 'version' };
      // Asks the Linux launcher for the terminal UI. Here it is already running.
      if (arg === '--tui') continue;
      return { kind: 'error', message: `Unknown option: ${arg}` };
    }
    const found = extractUrls(arg);
    if (found.length) urls.push(...found);
    else if (/^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(arg)) urls.push(`https://${arg}`);
    else return { kind: 'error', message: `Not a link: ${arg}` };
  }
  return { kind: 'run', urls: [...new Set(urls)] };
}

export function helpText(version: string): string {
  return [
    `Siphon ${version} - a download manager for yt-dlp`,
    '',
    'Usage',
    '  siphon                     open the terminal UI',
    '  siphon <url> [more urls]   open with these links ready to download',
    '  siphon --tui               open the terminal UI even where the desktop app would start',
    '  siphon --help              show this help',
    '  siphon --version           show the version',
    '',
    'In the app, the bottom two lines always list the keys that work on the current',
    'screen. Esc goes back, q quits from the main tabs, and Ctrl+C quits from anywhere.',
    '',
    'Environment',
    '  SIPHON_DATA_DIR   folder for settings, presets, history and downloaded tools',
    '  NO_COLOR          set to any value to turn colour off',
    '',
  ].join('\n');
}
