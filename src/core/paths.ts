import os from 'node:os';
import path from 'node:path';

export const APP_NAME = 'Siphon';
const DIR_NAME = 'siphon';

/** One data directory shared by the desktop app and the terminal UI, so presets and history match. */
export function dataDir(): string {
  if (process.env.SIPHON_DATA_DIR) return process.env.SIPHON_DATA_DIR;
  const home = os.homedir();
  if (process.platform === 'win32') {
    return path.join(process.env.APPDATA || path.join(home, 'AppData', 'Roaming'), DIR_NAME);
  }
  if (process.platform === 'darwin') {
    return path.join(home, 'Library', 'Application Support', DIR_NAME);
  }
  return path.join(process.env.XDG_CONFIG_HOME || path.join(home, '.config'), DIR_NAME);
}

export function defaultDownloadDir(): string {
  return path.join(os.homedir(), 'Downloads');
}

export function managedBinDir(dir = dataDir()): string {
  return path.join(dir, 'bin');
}

export function archivePath(dir = dataDir()): string {
  return path.join(dir, 'archive.txt');
}
