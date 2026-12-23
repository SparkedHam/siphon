// Shared types. This file must stay free of Node imports: the renderer uses it too.

export type Mode = 'video' | 'audio';

export type Quality =
  | 'best'
  | '4320'
  | '2160'
  | '1440'
  | '1080'
  | '720'
  | '480'
  | '360'
  | '240'
  | '144'
  | 'worst';

export type Container = 'auto' | 'mp4' | 'mkv' | 'webm' | 'mov';
export type VideoCodec = 'auto' | 'h264' | 'h265' | 'vp9' | 'av1';
export type AudioCodec = 'auto' | 'aac' | 'opus';
export type AudioFormat = 'best' | 'mp3' | 'm4a' | 'opus' | 'flac' | 'wav' | 'aac' | 'vorbis' | 'alac';
export type SubtitleFormat = 'best' | 'srt' | 'vtt' | 'ass';
export type SponsorBlockMode = 'off' | 'mark' | 'remove';
export type OverwriteMode = 'default' | 'skip' | 'overwrite';
export type CookieBrowser =
  | ''
  | 'chrome'
  | 'firefox'
  | 'safari'
  | 'edge'
  | 'brave'
  | 'opera'
  | 'vivaldi'
  | 'chromium';

/** Every user-facing yt-dlp choice. Flat on purpose so forms and presets stay simple. */
export interface DownloadOptions {
  mode: Mode;

  // Video selection
  quality: Quality;
  container: Container;
  videoCodec: VideoCodec;
  audioCodec: AudioCodec;
  maxFps: 'any' | '30' | '60';
  /** Re-encode into the container instead of remuxing. Slow, but always matches. */
  recode: boolean;

  // Exact format ids picked from the format table. Override quality/codec when set.
  formatVideoId: string;
  formatAudioId: string;
  /** Raw -f expression. Overrides everything above when set. */
  customFormat: string;

  // Audio extraction
  audioFormat: AudioFormat;
  /** '0' (best) to '10' (worst) VBR, or a bitrate such as '320K'. Empty means yt-dlp's default. */
  audioQuality: string;

  // Output
  outputDir: string;
  filenameTemplate: string;
  restrictFilenames: boolean;
  windowsFilenames: boolean;
  overwrite: OverwriteMode;
  /** Record finished ids and skip them next time. */
  useArchive: boolean;

  // Subtitles
  subsEnabled: boolean;
  subsAuto: boolean;
  subsLangs: string;
  subsEmbed: boolean;
  subsFormat: SubtitleFormat;

  // Embedding and sidecar files
  embedThumbnail: boolean;
  embedMetadata: boolean;
  embedChapters: boolean;
  writeThumbnail: boolean;
  writeDescription: boolean;
  writeInfoJson: boolean;

  // SponsorBlock
  sponsorBlockMode: SponsorBlockMode;
  sponsorBlockCategories: string[];

  // Trimming
  timeStart: string;
  timeEnd: string;
  forceKeyframes: boolean;
  splitChapters: boolean;

  // Playlists
  noPlaylist: boolean;
  playlistItems: string;

  // Network
  rateLimit: string;
  concurrentFragments: number;
  retries: string;
  proxy: string;
  forceIp: 'auto' | '4' | '6';
  sleepInterval: string;

  // Authentication
  cookiesFromBrowser: CookieBrowser;
  cookiesFile: string;

  // Misc
  liveFromStart: boolean;
  /** Anything else, typed exactly as on the command line. */
  extraArgs: string;
}

export interface Preset {
  id: string;
  name: string;
  builtin?: boolean;
  /** Only the fields a preset cares about; everything else comes from the defaults. */
  options: Partial<DownloadOptions>;
}

export interface FormatInfo {
  id: string;
  ext: string;
  width?: number;
  height?: number;
  fps?: number;
  vcodec?: string;
  acodec?: string;
  /** Total bitrate in kbit/s. */
  tbr?: number;
  abr?: number;
  filesize?: number;
  filesizeApprox?: boolean;
  note?: string;
  dynamicRange?: string;
  language?: string;
  protocol?: string;
  hasVideo: boolean;
  hasAudio: boolean;
}

export interface VideoInfo {
  kind: 'video';
  id: string;
  title: string;
  url: string;
  uploader?: string;
  duration?: number;
  thumbnail?: string;
  extractor?: string;
  isLive?: boolean;
  uploadDate?: string;
  formats: FormatInfo[];
  /** Distinct video heights, tallest first. */
  heights: number[];
  subtitleLangs: string[];
  autoSubtitleLangs: string[];
  chapterCount: number;
}

export interface PlaylistEntry {
  index: number;
  id: string;
  title: string;
  url: string;
  duration?: number;
  uploader?: string;
  thumbnail?: string;
}

export interface PlaylistInfo {
  kind: 'playlist';
  id: string;
  title: string;
  url: string;
  uploader?: string;
  entries: PlaylistEntry[];
}

export type ProbeResult = VideoInfo | PlaylistInfo;

export type JobStatus = 'queued' | 'running' | 'processing' | 'paused' | 'completed' | 'error' | 'canceled';

export interface JobProgress {
  /** 0..1 across all streams of the job, or null when unknown. */
  percent: number | null;
  downloadedBytes: number;
  totalBytes: number | null;
  /** Bytes per second. */
  speed: number | null;
  /** Seconds remaining for the current stream. */
  eta: number | null;
  /** 1-based index of the stream being downloaded (video, then audio, ...). */
  stream: number;
  streamCount: number;
}

export interface JobMeta {
  title?: string;
  thumbnail?: string;
  uploader?: string;
  duration?: number;
  /** Short human label for what will be saved, e.g. "1080p · MP4". */
  summary?: string;
  presetName?: string;
  playlistTitle?: string;
}

export interface NewJob extends JobMeta {
  url: string;
  options: DownloadOptions;
}

export interface Job extends JobMeta {
  id: string;
  url: string;
  options: DownloadOptions;
  status: JobStatus;
  progress: JobProgress;
  /** What yt-dlp is doing right now, e.g. "Merging". */
  phase?: string;
  /** When the URL expands to several items: which one is in flight. */
  itemIndex?: number;
  itemCount?: number;
  /** 1 for the first try; goes up when a temporary failure is retried automatically. */
  attempt?: number;
  /** Title of the item in flight, for jobs that cover several. */
  currentItem?: string;
  filePath?: string;
  files: string[];
  error?: string;
  note?: string;
  addedAt: number;
  startedAt?: number;
  finishedAt?: number;
}

export interface HistoryEntry extends JobMeta {
  id: string;
  url: string;
  filePath?: string;
  files: string[];
  bytes?: number;
  mode: Mode;
  finishedAt: number;
  options: DownloadOptions;
}

export type Theme = 'system' | 'dark' | 'light';

export interface Settings {
  defaults: DownloadOptions;
  maxConcurrent: number;
  theme: Theme;
  clipboardWatch: boolean;
  notifyOnComplete: boolean;
  /** Explicit binary paths. Empty means: find on the system, else use the managed copy. */
  ytdlpPath: string;
  ffmpegPath: string;
  /** Which JavaScript runtime yt-dlp should use for sites that need one (YouTube). */
  jsRuntime: JsRuntimeChoice;
  /** Optional explicit path for the chosen runtime. Ignored for auto, builtin and none. */
  jsRuntimePath: string;
  lastPresetId: string;
}

/** The runtimes yt-dlp supports. */
export type JsRuntimeName = 'deno' | 'node' | 'bun' | 'quickjs';
/** "builtin" is the Node that ships inside this app; "auto" picks the best one found. */
export type JsRuntimeChoice = 'auto' | JsRuntimeName | 'builtin' | 'none';

export type BinarySource = 'system' | 'managed' | 'custom';

export interface BinaryInfo {
  path: string | null;
  source: BinarySource | null;
  version: string | null;
}

export interface JsRuntimeInfo {
  /** Which runtime yt-dlp will use for sites that need one (YouTube). */
  kind: JsRuntimeName | 'none';
  path: string | null;
  source: 'system' | 'builtin' | 'custom' | null;
  version: string | null;
  /** What the setting asked for. */
  requested: JsRuntimeChoice;
  /** True when the requested runtime was not found, so the automatic pick is used instead. */
  fellBack: boolean;
  /** Every runtime found on this computer, for the picker. */
  available: Partial<Record<JsRuntimeName | 'builtin', string>>;
}

export interface BinaryStatus {
  ytdlp: BinaryInfo;
  ffmpeg: BinaryInfo;
  jsRuntime: JsRuntimeInfo;
}
