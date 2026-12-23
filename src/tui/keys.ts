// Keys shared by the four tab screens: switch tab, start a download, quit.

import os from 'node:os';
import path from 'node:path';
import type { Hint } from './components/Frame';
import { TABS, type AppContextValue } from './context';

export function handleTabKey(app: AppContextValue, input: string, key: { tab: boolean; shift: boolean }): boolean {
  const number = Number(input);
  if (input.length === 1 && number >= 1 && number <= TABS.length) {
    app.setTab(TABS[number - 1].id);
    return true;
  }
  if (key.tab) {
    const at = TABS.findIndex((t) => t.id === app.tab);
    app.setTab(TABS[(at + (key.shift ? -1 : 1) + TABS.length) % TABS.length].id);
    return true;
  }
  if (input === 'n') {
    app.push({ name: 'new' });
    return true;
  }
  if (input === 'q') {
    app.requestQuit();
    return true;
  }
  return false;
}

export const TAB_HINTS: Hint[] = [
  { keys: '1-4', label: 'Tabs' },
  { keys: 'q', label: 'Quit' },
];

export const homeDir = os.homedir();

/** Turns "~/Videos" into a full path. yt-dlp is not run through a shell, so nothing else would. */
export function expandHome(input: string): string {
  const value = input.trim();
  if (value === '~') return homeDir;
  if (value.startsWith('~/') || value.startsWith('~\\')) return path.join(homeDir, value.slice(2));
  return value;
}
