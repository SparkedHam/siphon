// The contract between the renderer and the main process.

import type {
  BinaryStatus,
  DownloadOptions,
  HistoryEntry,
  Job,
  NewJob,
  Preset,
  ProbeResult,
  Settings,
} from '../core/types';

export interface InitialState {
  settings: Settings;
  presets: Preset[];
  history: HistoryEntry[];
  jobs: Job[];
  binaries: BinaryStatus | null;
  platform: 'darwin' | 'win32' | 'linux';
  appVersion: string;
  dataDir: string;
}

export type JobAction = 'pause' | 'resume' | 'cancel' | 'remove';
export type QueueAction = 'pauseAll' | 'resumeAll' | 'clearFinished';
export type Tool = 'ytdlp' | 'ffmpeg';

export interface ToolProgress {
  tool: Tool;
  received: number;
  total: number | null;
}

export interface ToolResult {
  ok: boolean;
  message: string;
  binaries: BinaryStatus;
}

export interface ProbeRequest {
  requestId: string;
  url: string;
  noPlaylist?: boolean;
  options?: Pick<DownloadOptions, 'cookiesFromBrowser' | 'cookiesFile' | 'proxy' | 'forceIp'>;
}

/** Failures cross the bridge as data, because Electron mangles thrown messages. */
export type Result<T> = { ok: true; value: T } | { ok: false; error: string };

export interface SiphonEvents {
  'job:update': Job;
  'job:removed': string;
  history: HistoryEntry[];
  binaries: BinaryStatus;
  'tool:progress': ToolProgress;
  'clipboard:url': string;
  'open:urls': string[];
}

export interface SiphonApi {
  getInitial(): Promise<InitialState>;

  probe(request: ProbeRequest): Promise<Result<ProbeResult>>;
  cancelProbe(requestId: string): Promise<void>;

  addJobs(jobs: NewJob[]): Promise<Job[]>;
  jobAction(action: JobAction, id: string): Promise<void>;
  queueAction(action: QueueAction): Promise<void>;
  getLog(id: string): Promise<string[]>;

  updateSettings(patch: Partial<Settings>): Promise<Settings>;
  savePreset(input: { id?: string; name: string; options: Partial<DownloadOptions> }): Promise<Preset[]>;
  deletePreset(id: string): Promise<Preset[]>;
  removeHistory(ids: string[]): Promise<HistoryEntry[]>;
  clearHistory(): Promise<HistoryEntry[]>;

  chooseFolder(current?: string): Promise<string | null>;
  chooseFile(title: string): Promise<string | null>;
  openPath(path: string): Promise<Result<null>>;
  showInFolder(path: string): Promise<void>;
  openExternal(url: string): Promise<void>;
  filesExist(paths: string[]): Promise<boolean[]>;
  readClipboard(): Promise<string>;
  copyText(text: string): Promise<void>;

  refreshBinaries(): Promise<BinaryStatus>;
  installTool(tool: Tool): Promise<ToolResult>;
  updateYtDlp(): Promise<ToolResult>;

  on<K extends keyof SiphonEvents>(channel: K, listener: (payload: SiphonEvents[K]) => void): () => void;
}

export const EVENT_CHANNELS: (keyof SiphonEvents)[] = [
  'job:update',
  'job:removed',
  'history',
  'binaries',
  'tool:progress',
  'clipboard:url',
  'open:urls',
];
