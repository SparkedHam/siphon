// Asks yt-dlp what a URL is (one video with its formats, or a playlist) without downloading.

import { spawn } from 'node:child_process';
import { authArgs, networkArgs } from './options';
import { friendlyError } from './progress';
import type { DownloadOptions, FormatInfo, PlaylistEntry, ProbeResult } from './types';

export interface RunContext {
  ytdlpPath: string;
  /** --ffmpeg-location, --js-runtimes and friends. */
  baseArgs: string[];
  env: NodeJS.ProcessEnv;
}

type Raw = Record<string, any>;

const numberOrUndefined = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
const stringOrUndefined = (v: unknown): string | undefined => (typeof v === 'string' && v ? v : undefined);

function normalizeFormat(f: Raw): FormatInfo | null {
  const vcodec = stringOrUndefined(f.vcodec);
  const acodec = stringOrUndefined(f.acodec);
  const hasVideo = !!vcodec && vcodec !== 'none';
  const hasAudio = !!acodec && acodec !== 'none';
  if (f.ext === 'mhtml' || f.format_note === 'storyboard') return null;
  // Some extractors omit codecs entirely; treat those as a normal combined file.
  const unknown = !vcodec && !acodec;
  if (!hasVideo && !hasAudio && !unknown) return null;
  const exact = numberOrUndefined(f.filesize);
  const approx = numberOrUndefined(f.filesize_approx);
  return {
    id: String(f.format_id),
    ext: String(f.ext ?? ''),
    width: numberOrUndefined(f.width),
    height: numberOrUndefined(f.height),
    fps: numberOrUndefined(f.fps),
    vcodec: hasVideo ? vcodec : undefined,
    acodec: hasAudio ? acodec : undefined,
    tbr: numberOrUndefined(f.tbr),
    abr: numberOrUndefined(f.abr),
    filesize: exact ?? approx,
    filesizeApprox: exact == null && approx != null,
    note: stringOrUndefined(f.format_note),
    dynamicRange: stringOrUndefined(f.dynamic_range),
    language: stringOrUndefined(f.language),
    protocol: stringOrUndefined(f.protocol),
    hasVideo: hasVideo || unknown,
    hasAudio: hasAudio || unknown,
  };
}

export function shortSide(f: Pick<FormatInfo, 'width' | 'height'>): number {
  return f.width && f.height ? Math.min(f.width, f.height) : (f.height ?? 0);
}

function bestThumbnail(d: Raw): string | undefined {
  if (typeof d.thumbnail === 'string') return d.thumbnail;
  const list = Array.isArray(d.thumbnails) ? d.thumbnails : [];
  const last = list[list.length - 1];
  return typeof last?.url === 'string' ? last.url : undefined;
}

function entryUrl(e: Raw): string | undefined {
  return stringOrUndefined(e.url) ?? stringOrUndefined(e.webpage_url) ?? stringOrUndefined(e.original_url);
}

/** Channels nest playlists (Videos, Shorts, Live) inside a playlist; flatten to plain items. */
function collectEntries(d: Raw, out: PlaylistEntry[]): void {
  for (const e of Array.isArray(d.entries) ? d.entries : []) {
    if (!e) continue;
    if (Array.isArray(e.entries)) {
      collectEntries(e, out);
      continue;
    }
    const url = entryUrl(e);
    if (!url) continue;
    out.push({
      index: out.length + 1,
      id: String(e.id ?? url),
      title: stringOrUndefined(e.title) ?? url,
      url,
      duration: numberOrUndefined(e.duration),
      uploader: stringOrUndefined(e.uploader) ?? stringOrUndefined(e.channel),
      thumbnail: bestThumbnail(e),
    });
  }
}

export function normalizeProbe(d: Raw, requestedUrl: string): ProbeResult {
  if (d._type === 'playlist' || Array.isArray(d.entries)) {
    const entries: PlaylistEntry[] = [];
    collectEntries(d, entries);
    return {
      kind: 'playlist',
      id: String(d.id ?? requestedUrl),
      title: stringOrUndefined(d.title) ?? 'Playlist',
      url: stringOrUndefined(d.webpage_url) ?? requestedUrl,
      uploader: stringOrUndefined(d.uploader) ?? stringOrUndefined(d.channel),
      entries,
    };
  }
  const formats = (Array.isArray(d.formats) ? d.formats : []).map(normalizeFormat).filter((f: FormatInfo | null): f is FormatInfo => !!f);
  // "Resolution" is the short side, so a vertical 1080x1920 clip still counts as 1080p.
  const heights = [...new Set<number>(formats.filter((f: FormatInfo) => f.hasVideo && f.height).map(shortSide))].sort((a, b) => b - a);
  return {
    kind: 'video',
    id: String(d.id ?? requestedUrl),
    title: stringOrUndefined(d.title) ?? requestedUrl,
    url: stringOrUndefined(d.webpage_url) ?? requestedUrl,
    uploader: stringOrUndefined(d.uploader) ?? stringOrUndefined(d.channel),
    duration: numberOrUndefined(d.duration),
    thumbnail: bestThumbnail(d),
    extractor: stringOrUndefined(d.extractor_key) ?? stringOrUndefined(d.extractor),
    isLive: d.is_live === true,
    uploadDate: stringOrUndefined(d.upload_date),
    formats,
    heights,
    subtitleLangs: Object.keys(d.subtitles ?? {}).filter((l) => l !== 'live_chat'),
    autoSubtitleLangs: Object.keys(d.automatic_captions ?? {}),
    chapterCount: Array.isArray(d.chapters) ? d.chapters.length : 0,
  };
}

export interface ProbeOptions {
  /** Cookies and proxy settings so private or region-locked links can be looked up. */
  options?: Pick<DownloadOptions, 'cookiesFromBrowser' | 'cookiesFile' | 'proxy' | 'forceIp'>;
  /** Treat a video that sits inside a playlist as just that video. */
  noPlaylist?: boolean;
  signal?: AbortSignal;
}

export function probe(ctx: RunContext, url: string, opts: ProbeOptions = {}): Promise<ProbeResult> {
  const args = [...ctx.baseArgs, '-J', '--flat-playlist', '--no-warnings', '--no-colors'];
  if (opts.noPlaylist) args.push('--no-playlist');
  if (opts.options) args.push(...authArgs(opts.options), ...networkArgs(opts.options));
  args.push('--', url);

  return new Promise((resolve, reject) => {
    const child = spawn(ctx.ytdlpPath, args, { env: ctx.env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    const out: Buffer[] = [];
    let err = '';
    let settled = false;
    const finish = (fn: () => void) => {
      if (settled) return;
      settled = true;
      opts.signal?.removeEventListener('abort', onAbort);
      fn();
    };
    const onAbort = () => {
      child.kill();
      finish(() => reject(new Error('Canceled')));
    };
    if (opts.signal?.aborted) return onAbort();
    opts.signal?.addEventListener('abort', onAbort);

    child.stdout.on('data', (chunk: Buffer) => out.push(chunk));
    child.stderr.on('data', (chunk: Buffer) => (err += chunk.toString('utf8')));
    child.on('error', (error) => finish(() => reject(error)));
    child.on('close', (code) => {
      finish(() => {
        const text = Buffer.concat(out).toString('utf8').trim();
        if (text) {
          try {
            const data = JSON.parse(text);
            if (data) return resolve(normalizeProbe(data, url));
          } catch {
            // fall through to the error below
          }
        }
        const errors = err.split(/\r?\n/).filter((l) => l.startsWith('ERROR:')).map((l) => l.slice(6).trim());
        const message = errors[errors.length - 1] ?? (err.trim().split(/\r?\n/).pop() || `yt-dlp exited with code ${code}`);
        reject(new Error(friendlyError(message)));
      });
    });
  });
}
