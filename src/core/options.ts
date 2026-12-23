// Turns DownloadOptions into yt-dlp arguments. Pure: no Node imports, safe for the renderer.

import type { AudioFormat, Container, DownloadOptions, Preset, Quality } from './types';

export const QUALITIES: { value: Quality; label: string }[] = [
  { value: 'best', label: 'Best available' },
  { value: '4320', label: '8K (4320p)' },
  { value: '2160', label: '4K (2160p)' },
  { value: '1440', label: '1440p' },
  { value: '1080', label: '1080p' },
  { value: '720', label: '720p' },
  { value: '480', label: '480p' },
  { value: '360', label: '360p' },
  { value: '240', label: '240p' },
  { value: '144', label: '144p' },
  { value: 'worst', label: 'Smallest file' },
];

export const CONTAINERS: { value: Container; label: string; hint: string }[] = [
  { value: 'mp4', label: 'MP4', hint: 'Plays almost everywhere' },
  { value: 'mkv', label: 'MKV', hint: 'Holds any codec, subtitles and chapters' },
  { value: 'webm', label: 'WebM', hint: 'VP9/AV1 with Opus' },
  { value: 'mov', label: 'MOV', hint: 'QuickTime' },
  { value: 'auto', label: 'Auto', hint: "Whatever fits the streams, no remux" },
];

export const AUDIO_FORMATS: { value: AudioFormat; label: string; lossy: boolean }[] = [
  { value: 'best', label: 'Original (no re-encode)', lossy: false },
  { value: 'mp3', label: 'MP3', lossy: true },
  { value: 'm4a', label: 'M4A (AAC)', lossy: true },
  { value: 'opus', label: 'Opus', lossy: true },
  { value: 'vorbis', label: 'Ogg Vorbis', lossy: true },
  { value: 'aac', label: 'AAC (raw)', lossy: true },
  { value: 'flac', label: 'FLAC', lossy: false },
  { value: 'alac', label: 'ALAC', lossy: false },
  { value: 'wav', label: 'WAV', lossy: false },
];

export const AUDIO_QUALITIES: { value: string; label: string }[] = [
  { value: '', label: 'Default' },
  { value: '0', label: 'Best VBR' },
  { value: '320K', label: '320 kbps' },
  { value: '256K', label: '256 kbps' },
  { value: '192K', label: '192 kbps' },
  { value: '128K', label: '128 kbps' },
  { value: '96K', label: '96 kbps' },
];

export const SPONSORBLOCK_CATEGORIES: { value: string; label: string }[] = [
  { value: 'sponsor', label: 'Sponsor' },
  { value: 'selfpromo', label: 'Self-promotion' },
  { value: 'interaction', label: 'Interaction reminder' },
  { value: 'intro', label: 'Intro' },
  { value: 'outro', label: 'Outro' },
  { value: 'preview', label: 'Preview / recap' },
  { value: 'filler', label: 'Filler' },
  { value: 'music_offtopic', label: 'Non-music section' },
];

export const DEFAULT_TEMPLATE = '%(title)s [%(id)s].%(ext)s';

export const TEMPLATE_EXAMPLES: { label: string; value: string }[] = [
  { label: 'Title [id]', value: '%(title)s [%(id)s].%(ext)s' },
  { label: 'Title', value: '%(title)s.%(ext)s' },
  { label: 'Uploader - Title', value: '%(uploader)s - %(title)s.%(ext)s' },
  { label: 'Date - Title', value: '%(upload_date>%Y-%m-%d)s - %(title)s.%(ext)s' },
  { label: 'Uploader / Title', value: '%(uploader)s/%(title)s.%(ext)s' },
  { label: 'Playlist / 01 - Title', value: '%(playlist_title)s/%(playlist_index)02d - %(title)s.%(ext)s' },
];

export function defaultOptions(outputDir = ''): DownloadOptions {
  return {
    mode: 'video',
    quality: 'best',
    container: 'mp4',
    videoCodec: 'auto',
    audioCodec: 'auto',
    maxFps: 'any',
    recode: false,
    formatVideoId: '',
    formatAudioId: '',
    customFormat: '',
    audioFormat: 'mp3',
    audioQuality: '0',
    outputDir,
    filenameTemplate: DEFAULT_TEMPLATE,
    restrictFilenames: false,
    windowsFilenames: false,
    overwrite: 'default',
    useArchive: false,
    subsEnabled: false,
    subsAuto: false,
    subsLangs: 'en.*',
    subsEmbed: true,
    subsFormat: 'best',
    embedThumbnail: false,
    embedMetadata: true,
    embedChapters: true,
    writeThumbnail: false,
    writeDescription: false,
    writeInfoJson: false,
    sponsorBlockMode: 'off',
    sponsorBlockCategories: ['sponsor'],
    timeStart: '',
    timeEnd: '',
    forceKeyframes: false,
    splitChapters: false,
    noPlaylist: false,
    playlistItems: '',
    rateLimit: '',
    concurrentFragments: 4,
    retries: '',
    proxy: '',
    forceIp: 'auto',
    sleepInterval: '',
    cookiesFromBrowser: '',
    cookiesFile: '',
    liveFromStart: false,
    extraArgs: '',
  };
}

export const BUILTIN_PRESETS: Preset[] = [
  {
    id: 'builtin-best-mp4',
    name: 'Best quality · MP4',
    builtin: true,
    options: { mode: 'video', quality: 'best', container: 'mp4', videoCodec: 'auto', audioCodec: 'auto' },
  },
  {
    id: 'builtin-1080-compat',
    name: '1080p · MP4 (H.264, plays anywhere)',
    builtin: true,
    options: { mode: 'video', quality: '1080', container: 'mp4', videoCodec: 'h264', audioCodec: 'aac' },
  },
  {
    id: 'builtin-720-compat',
    name: '720p · MP4 (small)',
    builtin: true,
    options: { mode: 'video', quality: '720', container: 'mp4', videoCodec: 'h264', audioCodec: 'aac' },
  },
  {
    id: 'builtin-best-mkv',
    name: 'Archive · MKV with subtitles and chapters',
    builtin: true,
    options: {
      mode: 'video',
      quality: 'best',
      container: 'mkv',
      videoCodec: 'auto',
      audioCodec: 'auto',
      subsEnabled: true,
      subsEmbed: true,
      embedThumbnail: true,
      embedMetadata: true,
      embedChapters: true,
    },
  },
  {
    id: 'builtin-mp3',
    name: 'Audio · MP3 320 kbps',
    builtin: true,
    options: { mode: 'audio', audioFormat: 'mp3', audioQuality: '320K', embedThumbnail: true, embedMetadata: true },
  },
  {
    id: 'builtin-m4a',
    name: 'Audio · M4A',
    builtin: true,
    options: { mode: 'audio', audioFormat: 'm4a', audioQuality: '0', embedThumbnail: true, embedMetadata: true },
  },
  {
    id: 'builtin-audio-original',
    name: 'Audio · Original stream',
    builtin: true,
    options: { mode: 'audio', audioFormat: 'best', audioQuality: '' },
  },
];

/** A preset says how to download, not where: the folder and per-download picks stay out. */
const NON_PRESET_KEYS: (keyof DownloadOptions)[] = [
  'outputDir',
  'formatVideoId',
  'formatAudioId',
  'timeStart',
  'timeEnd',
  'playlistItems',
];

export function presetOptionsFrom(options: DownloadOptions): Partial<DownloadOptions> {
  const out: Partial<DownloadOptions> = { ...options };
  for (const key of NON_PRESET_KEYS) delete out[key];
  return out;
}

export function applyPreset(base: DownloadOptions, preset: Preset): DownloadOptions {
  const next = { ...base, ...preset.options };
  // A preset describes a quality rule, so drop any exact format picked for the previous video.
  next.formatVideoId = '';
  next.formatAudioId = '';
  if (!preset.options.customFormat) next.customFormat = '';
  if (!next.outputDir) next.outputDir = base.outputDir;
  return next;
}

/** Fills gaps in stored options (older settings files, hand-edited presets). */
export function normalizeOptions(partial: Partial<DownloadOptions> | undefined, outputDir = ''): DownloadOptions {
  const base = defaultOptions(outputDir);
  const merged = { ...base, ...(partial ?? {}) } as DownloadOptions;
  if (!merged.outputDir) merged.outputDir = outputDir;
  if (!Array.isArray(merged.sponsorBlockCategories)) merged.sponsorBlockCategories = base.sponsorBlockCategories;
  if (!merged.filenameTemplate.trim()) merged.filenameTemplate = base.filenameTemplate;
  return merged;
}

/** Splits a command-line fragment the way a shell would: spaces separate, quotes group. */
export function splitArgs(input: string): string[] {
  const out: string[] = [];
  let current = '';
  let quote: '"' | "'" | null = null;
  let started = false;
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (quote) {
      if (ch === quote) quote = null;
      else if (ch === '\\' && quote === '"' && (input[i + 1] === '"' || input[i + 1] === '\\')) current += input[++i];
      else current += ch;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
      started = true;
    } else if (/\s/.test(ch)) {
      if (started || current) out.push(current);
      current = '';
      started = false;
    } else {
      current += ch;
    }
  }
  if (started || current) out.push(current);
  return out;
}

const VCODEC_SORT: Record<string, string> = { h264: 'h264', h265: 'h265', vp9: 'vp9', av1: 'av01' };

const THUMBNAIL_AUDIO: AudioFormat[] = ['best', 'mp3', 'm4a', 'opus', 'flac', 'vorbis', 'alac'];

/** Whether yt-dlp can embed a cover image into the file these options produce. */
export function canEmbedThumbnail(o: DownloadOptions): boolean {
  if (o.mode === 'audio') return THUMBNAIL_AUDIO.includes(o.audioFormat);
  return o.container !== 'webm';
}

function formatSelection(o: DownloadOptions): string[] {
  const args: string[] = [];
  const custom = o.customFormat.trim();

  if (o.mode === 'audio') {
    if (custom) args.push('-f', custom);
    else if (o.formatAudioId) args.push('-f', o.formatAudioId);
    else args.push('-f', 'ba/b');
    args.push('-x');
    if (o.audioFormat !== 'best') {
      args.push('--audio-format', o.audioFormat);
      if (o.audioQuality.trim()) args.push('--audio-quality', o.audioQuality.trim());
    }
    return args;
  }

  if (custom) {
    args.push('-f', custom);
  } else if (o.formatVideoId || o.formatAudioId) {
    const video = o.formatVideoId || 'bv*';
    const audio = o.formatAudioId || 'ba';
    // The fallback covers sites where the picked video already carries the only audio.
    args.push('-f', `${video}+${audio}/${video}`);
  } else if (o.quality === 'worst') {
    // Sorting ascending is yt-dlp's recommended route; "wv*+wa" can land on broken stub streams.
    args.push('-f', 'bv*+ba/b', '-S', '+size,+br,+res,+fps');
  } else {
    args.push('-f', 'bv*+ba/b');
    const sort: string[] = [];
    if (o.quality !== 'best') sort.push(`res:${o.quality}`);
    if (o.maxFps !== 'any') sort.push(`fps:${o.maxFps}`);
    let vcodec = o.videoCodec;
    let acodec = o.audioCodec;
    // WebM only holds VP8/VP9/AV1 with Vorbis/Opus, so steer the pick toward streams that fit.
    if (o.container === 'webm' && !o.recode) {
      if (vcodec === 'auto' || vcodec === 'h264' || vcodec === 'h265') vcodec = 'vp9';
      acodec = 'opus';
    }
    if (vcodec !== 'auto') sort.push(`vcodec:${VCODEC_SORT[vcodec]}`);
    if (acodec !== 'auto') sort.push(`acodec:${acodec}`);
    if (sort.length) args.push('-S', sort.join(','));
  }

  if (o.container !== 'auto') {
    args.push('--merge-output-format', o.container);
    args.push(o.recode ? '--recode-video' : '--remux-video', o.container);
  }
  return args;
}

export interface BuildContext {
  /** Where the "already downloaded" archive lives, when useArchive is on. */
  archivePath?: string;
}

/** The user-facing part of the command line: everything except the URL and machine plumbing. */
export function buildArgs(o: DownloadOptions, ctx: BuildContext = {}): string[] {
  const args: string[] = [...formatSelection(o)];

  if (o.outputDir) args.push('-P', o.outputDir);
  args.push('-o', o.filenameTemplate.trim() || DEFAULT_TEMPLATE);
  if (o.restrictFilenames) args.push('--restrict-filenames');
  if (o.windowsFilenames) args.push('--windows-filenames');
  if (o.overwrite === 'skip') args.push('--no-overwrites');
  if (o.overwrite === 'overwrite') args.push('--force-overwrites');
  if (o.useArchive && ctx.archivePath) args.push('--download-archive', ctx.archivePath);

  if (o.subsEnabled) {
    args.push('--write-subs');
    if (o.subsAuto) args.push('--write-auto-subs');
    if (o.subsLangs.trim()) args.push('--sub-langs', o.subsLangs.replace(/\s+/g, ''));
    if (o.subsFormat !== 'best') args.push('--convert-subs', o.subsFormat);
    if (o.subsEmbed && o.mode === 'video') args.push('--embed-subs');
  }

  if (o.embedThumbnail && canEmbedThumbnail(o)) args.push('--embed-thumbnail');
  if (o.embedMetadata) args.push('--embed-metadata');
  if (o.embedChapters && o.mode === 'video') args.push('--embed-chapters');
  if (o.writeThumbnail) args.push('--write-thumbnail');
  if (o.writeDescription) args.push('--write-description');
  if (o.writeInfoJson) args.push('--write-info-json');

  if (o.sponsorBlockMode !== 'off' && o.sponsorBlockCategories.length) {
    const flag = o.sponsorBlockMode === 'remove' ? '--sponsorblock-remove' : '--sponsorblock-mark';
    args.push(flag, o.sponsorBlockCategories.join(','));
  }

  const start = o.timeStart.trim();
  const end = o.timeEnd.trim();
  if (start || end) {
    args.push('--download-sections', `*${start || '0'}-${end || 'inf'}`);
    if (o.forceKeyframes) args.push('--force-keyframes-at-cuts');
  }
  if (o.splitChapters) args.push('--split-chapters');

  if (o.noPlaylist) args.push('--no-playlist');
  if (o.playlistItems.trim()) args.push('--playlist-items', o.playlistItems.replace(/\s+/g, ''));

  if (o.rateLimit.trim()) args.push('--limit-rate', o.rateLimit.trim());
  if (o.concurrentFragments > 1) args.push('--concurrent-fragments', String(o.concurrentFragments));
  if (o.retries.trim()) args.push('--retries', o.retries.trim());
  if (o.proxy.trim()) args.push('--proxy', o.proxy.trim());
  if (o.forceIp === '4') args.push('--force-ipv4');
  if (o.forceIp === '6') args.push('--force-ipv6');
  if (o.sleepInterval.trim()) args.push('--sleep-interval', o.sleepInterval.trim());

  args.push(...authArgs(o));

  if (o.liveFromStart) args.push('--live-from-start');
  args.push(...splitArgs(o.extraArgs));
  return args;
}

/** Arguments that also matter when only looking a URL up (private videos, proxies). */
export function authArgs(o: Pick<DownloadOptions, 'cookiesFromBrowser' | 'cookiesFile'>): string[] {
  const args: string[] = [];
  if (o.cookiesFromBrowser) args.push('--cookies-from-browser', o.cookiesFromBrowser);
  if (o.cookiesFile.trim()) args.push('--cookies', o.cookiesFile.trim());
  return args;
}

export function networkArgs(o: Pick<DownloadOptions, 'proxy' | 'forceIp'>): string[] {
  const args: string[] = [];
  if (o.proxy.trim()) args.push('--proxy', o.proxy.trim());
  if (o.forceIp === '4') args.push('--force-ipv4');
  if (o.forceIp === '6') args.push('--force-ipv6');
  return args;
}

export function quoteArg(arg: string): string {
  if (arg === '') return "''";
  if (/^[A-Za-z0-9_\-+=:,./@%]+$/.test(arg)) return arg;
  return `'${arg.replace(/'/g, `'\\''`)}'`;
}

/** The command a person could paste into a terminal to get the same download. */
export function commandPreview(o: DownloadOptions, url: string, ctx: BuildContext = {}): string {
  return ['yt-dlp', ...buildArgs(o, ctx), url || '<url>'].map(quoteArg).join(' ');
}

/** Short label for a queue row, e.g. "1080p · MP4 · H.264" or "MP3 · 320 kbps". */
export function summarizeOptions(o: DownloadOptions): string {
  if (o.mode === 'audio') {
    const fmt = AUDIO_FORMATS.find((f) => f.value === o.audioFormat);
    const parts = [o.audioFormat === 'best' ? 'Audio · original' : `Audio · ${fmt?.label ?? o.audioFormat}`];
    if (fmt?.lossy && /K$/i.test(o.audioQuality)) parts.push(`${o.audioQuality.replace(/K$/i, '')} kbps`);
    return parts.join(' · ');
  }
  const parts: string[] = [];
  if (o.customFormat.trim()) parts.push(`-f ${o.customFormat.trim()}`);
  else if (o.formatVideoId || o.formatAudioId) parts.push(`Format ${[o.formatVideoId, o.formatAudioId].filter(Boolean).join('+')}`);
  else if (o.quality === 'best') parts.push('Best');
  else if (o.quality === 'worst') parts.push('Smallest');
  else parts.push(`${o.quality}p`);
  if (o.container !== 'auto') parts.push(o.container.toUpperCase());
  if (o.videoCodec !== 'auto' && !o.formatVideoId && !o.customFormat.trim()) {
    parts.push({ h264: 'H.264', h265: 'H.265', vp9: 'VP9', av1: 'AV1' }[o.videoCodec]);
  }
  return parts.join(' · ');
}
