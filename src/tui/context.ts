// What every screen can reach: the engine, navigation, the body size, and the notice line.

import { createContext, useContext } from 'react';
import type { Engine } from '../core/engine';
import type { BinaryStatus, DownloadOptions } from '../core/types';

export type Tab = 'queue' | 'history' | 'presets' | 'settings';

export const TABS: { id: Tab; label: string }[] = [
  { id: 'queue', label: 'Queue' },
  { id: 'history', label: 'History' },
  { id: 'presets', label: 'Presets' },
  { id: 'settings', label: 'Settings' },
];

/** Screens that sit on top of a tab. Esc pops back to whatever was underneath. */
export type Route =
  | { name: 'new'; urls?: string[]; options?: DownloadOptions; presetName?: string }
  | { name: 'log'; jobId: string }
  | { name: 'tools' }
  | { name: 'defaults' }
  | { name: 'quit' };

export type NoticeKind = 'info' | 'ok' | 'warn' | 'error';

export interface Notice {
  text: string;
  kind: NoticeKind;
}

export interface ScreenSize {
  columns: number;
  rows: number;
  /** Cells available to a screen's body, inside the frame. */
  width: number;
  height: number;
}

export interface AppContextValue {
  engine: Engine;
  binaries: BinaryStatus | null;
  size: ScreenSize;
  tab: Tab;
  setTab(tab: Tab): void;
  push(route: Route): void;
  pop(): void;
  notice: Notice | null;
  notify(text: string, kind?: NoticeKind): void;
  /** Quits, asking first when downloads are still running. */
  requestQuit(): void;
  /** Quits right away: stops downloads, saves, restores the terminal. */
  quitNow(): void;
  /** Small per-session memory so a list keeps its place when you come back to it. */
  memory: Map<string, unknown>;
}

export const AppContext = createContext<AppContextValue | null>(null);

export function useApp(): AppContextValue {
  const value = useContext(AppContext);
  if (!value) throw new Error('AppContext is missing');
  return value;
}

export const HEADER_ROWS = 2;
export const FOOTER_ROWS = 3;
export const MIN_COLUMNS = 60;
export const MIN_ROWS = 16;
