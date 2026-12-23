// JSON files in the data directory: settings, presets, history and the unfinished queue.

import { randomUUID } from 'node:crypto';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { BUILTIN_PRESETS, defaultOptions, normalizeOptions } from './options';
import { defaultDownloadDir } from './paths';
import type { DownloadOptions, HistoryEntry, Job, Preset, Settings } from './types';

const HISTORY_LIMIT = 2000;

async function readJson<T>(file: string): Promise<T | null> {
  try {
    return JSON.parse(await fsp.readFile(file, 'utf8')) as T;
  } catch {
    return null;
  }
}

async function writeJson(file: string, value: unknown): Promise<void> {
  await fsp.mkdir(path.dirname(file), { recursive: true });
  const temp = `${file}.${process.pid}.tmp`;
  await fsp.writeFile(temp, JSON.stringify(value, null, 2), 'utf8');
  await fsp.rename(temp, file);
}

export function defaultSettings(): Settings {
  return {
    defaults: defaultOptions(defaultDownloadDir()),
    maxConcurrent: 3,
    theme: 'system',
    clipboardWatch: false,
    notifyOnComplete: true,
    ytdlpPath: '',
    ffmpegPath: '',
    jsRuntime: 'auto',
    jsRuntimePath: '',
    lastPresetId: '',
  };
}

export class Store {
  settings: Settings = defaultSettings();
  private userPresets: Preset[] = [];
  private history: HistoryEntry[] = [];
  private writes: Promise<void> = Promise.resolve();

  constructor(readonly dir: string) {}

  private file(name: string): string {
    return path.join(this.dir, name);
  }

  /** Serializes writes so two quick saves cannot interleave. */
  private queueWrite(name: string, value: () => unknown): Promise<void> {
    this.writes = this.writes.then(() => writeJson(this.file(name), value())).catch(() => undefined);
    return this.writes;
  }

  async load(): Promise<void> {
    const base = defaultSettings();
    const saved = await readJson<Partial<Settings>>(this.file('settings.json'));
    this.settings = {
      ...base,
      ...(saved ?? {}),
      defaults: normalizeOptions(saved?.defaults, base.defaults.outputDir),
    };
    this.settings.maxConcurrent = clampConcurrent(this.settings.maxConcurrent);
    this.userPresets = (await readJson<Preset[]>(this.file('presets.json'))) ?? [];
    this.history = (await readJson<HistoryEntry[]>(this.file('history.json'))) ?? [];
  }

  flush(): Promise<void> {
    return this.writes;
  }

  updateSettings(patch: Partial<Settings>): Settings {
    this.settings = { ...this.settings, ...patch };
    if (patch.defaults) this.settings.defaults = normalizeOptions(patch.defaults, defaultDownloadDir());
    this.settings.maxConcurrent = clampConcurrent(this.settings.maxConcurrent);
    void this.queueWrite('settings.json', () => this.settings);
    return this.settings;
  }

  // Presets

  listPresets(): Preset[] {
    return [...BUILTIN_PRESETS, ...this.userPresets];
  }

  savePreset(input: { id?: string; name: string; options: Partial<DownloadOptions> }): Preset {
    const name = input.name.trim() || 'Untitled preset';
    const existing = input.id ? this.userPresets.find((p) => p.id === input.id) : undefined;
    if (existing) {
      existing.name = name;
      existing.options = input.options;
      void this.queueWrite('presets.json', () => this.userPresets);
      return existing;
    }
    const preset: Preset = { id: randomUUID(), name, options: input.options };
    this.userPresets.push(preset);
    void this.queueWrite('presets.json', () => this.userPresets);
    return preset;
  }

  deletePreset(id: string): void {
    this.userPresets = this.userPresets.filter((p) => p.id !== id);
    void this.queueWrite('presets.json', () => this.userPresets);
  }

  // History (newest first)

  listHistory(): HistoryEntry[] {
    return this.history;
  }

  addHistory(entry: HistoryEntry): void {
    this.history = [entry, ...this.history.filter((h) => h.id !== entry.id)].slice(0, HISTORY_LIMIT);
    void this.queueWrite('history.json', () => this.history);
  }

  removeHistory(ids: string[]): void {
    const drop = new Set(ids);
    this.history = this.history.filter((h) => !drop.has(h.id));
    void this.queueWrite('history.json', () => this.history);
  }

  clearHistory(): void {
    this.history = [];
    void this.queueWrite('history.json', () => this.history);
  }

  // Unfinished queue, so a restart does not lose what was waiting.

  async loadQueue(): Promise<Job[]> {
    return (await readJson<Job[]>(this.file('queue.json'))) ?? [];
  }

  saveQueue(jobs: Job[]): void {
    void this.queueWrite('queue.json', () => jobs);
  }
}

function clampConcurrent(value: unknown): number {
  const n = Math.round(Number(value));
  return Number.isFinite(n) ? Math.min(8, Math.max(1, n)) : 3;
}
