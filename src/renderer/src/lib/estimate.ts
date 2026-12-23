import { QUALITIES } from '../../../core/options';
import type { DownloadOptions, FormatInfo, Quality, VideoInfo } from '../../../core/types';

const shortSide = (f: FormatInfo): number => (f.width && f.height ? Math.min(f.width, f.height) : (f.height ?? 0));

// Mirrors yt-dlp's default preference between codecs at the same resolution.
function codecRank(codec: string | undefined): number {
  const c = (codec ?? '').toLowerCase();
  if (c.startsWith('av01')) return 5;
  if (c.startsWith('vp09') || c.startsWith('vp9')) return 4;
  if (c.startsWith('hev') || c.startsWith('hvc')) return 3;
  if (c.startsWith('avc') || c.startsWith('h264')) return 2;
  return 1;
}

const CODEC_PREFIX: Record<string, string[]> = {
  h264: ['avc', 'h264'],
  h265: ['hev', 'hvc', 'h265'],
  vp9: ['vp09', 'vp9'],
  av1: ['av01'],
};

function sizeOf(f: FormatInfo, duration: number | undefined): number | null {
  if (f.filesize) return f.filesize;
  if (f.tbr && duration) return f.tbr * 125 * duration;
  return null;
}

function narrow<T>(list: T[], keep: (item: T) => boolean): T[] {
  const kept = list.filter(keep);
  return kept.length ? kept : list;
}

/** Which streams the current rules will most likely pick. Used for the size estimate only. */
function pickVideo(info: VideoInfo, o: DownloadOptions): FormatInfo | undefined {
  if (o.formatVideoId) return info.formats.find((f) => f.id === o.formatVideoId);
  let pool = info.formats.filter((f) => f.hasVideo);
  if (!pool.length) return undefined;
  if (o.quality === 'worst') {
    return [...pool].sort((a, b) => (sizeOf(a, info.duration) ?? Infinity) - (sizeOf(b, info.duration) ?? Infinity))[0];
  }
  if (o.quality !== 'best') {
    const limit = Number(o.quality);
    const under = pool.filter((f) => shortSide(f) <= limit);
    pool = under.length ? under : [[...pool].sort((a, b) => shortSide(a) - shortSide(b))[0]];
  }
  const top = Math.max(...pool.map(shortSide));
  pool = pool.filter((f) => shortSide(f) === top);
  if (o.maxFps !== 'any') pool = narrow(pool, (f) => (f.fps ?? 0) <= Number(o.maxFps));
  const codec = o.container === 'webm' && !o.recode && ['auto', 'h264', 'h265'].includes(o.videoCodec) ? 'vp9' : o.videoCodec;
  if (codec !== 'auto') pool = narrow(pool, (f) => CODEC_PREFIX[codec].some((p) => (f.vcodec ?? '').toLowerCase().startsWith(p)));
  return [...pool].sort(
    (a, b) => (b.fps ?? 0) - (a.fps ?? 0) || codecRank(b.vcodec) - codecRank(a.vcodec) || (b.tbr ?? 0) - (a.tbr ?? 0),
  )[0];
}

function pickAudio(info: VideoInfo, o: DownloadOptions): FormatInfo | undefined {
  if (o.formatAudioId) return info.formats.find((f) => f.id === o.formatAudioId);
  const pool = info.formats.filter((f) => f.hasAudio && !f.hasVideo);
  if (o.mode === 'video' && o.quality === 'worst') {
    return [...pool].sort((a, b) => (sizeOf(a, info.duration) ?? Infinity) - (sizeOf(b, info.duration) ?? Infinity))[0];
  }
  return [...pool].sort((a, b) => (b.abr ?? b.tbr ?? 0) - (a.abr ?? a.tbr ?? 0))[0];
}

/** A rough download size in bytes, or null when it cannot be guessed. */
export function estimateSize(info: VideoInfo, o: DownloadOptions): number | null {
  if (o.customFormat.trim()) return null;
  const start = parseTime(o.timeStart) ?? 0;
  const end = parseTime(o.timeEnd) ?? info.duration;
  const share = info.duration && end != null && (o.timeStart.trim() || o.timeEnd.trim()) ? Math.max(0, Math.min(1, (end - start) / info.duration)) : 1;

  if (o.mode === 'audio') {
    const kbps = /^(\d+)k$/i.exec(o.audioQuality.trim());
    if (o.audioFormat !== 'best' && kbps && info.duration && !['flac', 'wav', 'alac'].includes(o.audioFormat)) {
      return Number(kbps[1]) * 125 * info.duration * share;
    }
    const audio = pickAudio(info, o) ?? info.formats.find((f) => f.hasAudio);
    const size = audio ? sizeOf(audio, info.duration) : null;
    return size == null ? null : size * share;
  }

  const video = pickVideo(info, o);
  if (!video) return null;
  let total = sizeOf(video, info.duration);
  if (total == null) return null;
  if (!video.hasAudio) {
    const audio = pickAudio(info, o);
    const audioSize = audio ? sizeOf(audio, info.duration) : null;
    if (audioSize != null) total += audioSize;
  }
  return total * share;
}

function parseTime(text: string): number | null {
  const t = text.trim();
  if (!t) return null;
  const parts = t.split(':').map(Number);
  if (parts.some((n) => !Number.isFinite(n))) return null;
  return parts.reduce((sum, n) => sum * 60 + n, 0);
}

/** The quality choices worth offering for a probed video, tallest first. */
export function qualityChoices(info: VideoInfo | undefined, current: Quality): { value: Quality; label: string }[] {
  if (!info || !info.heights.length) return QUALITIES;
  const max = info.heights[0];
  const has60 = (limit: number) => info.formats.some((f) => f.hasVideo && shortSide(f) === limit && (f.fps ?? 0) > 30);
  return QUALITIES.filter((q) => {
    if (q.value === 'best' || q.value === 'worst' || q.value === current) return true;
    return info.heights.includes(Number(q.value));
  }).map((q) => {
    if (q.value === 'best') return { value: q.value, label: `Best available (${max}p${has60(max) ? '60' : ''})` };
    if (q.value === 'worst') return q;
    const n = Number(q.value);
    if (!info.heights.includes(n)) return { value: q.value, label: `Up to ${n}p (this video tops out at ${max}p)` };
    return { value: q.value, label: `${q.label}${has60(n) ? ' · 60 fps' : ''}` };
  });
}

export function joinPath(dir: string, name: string, platform: string): string {
  const sep = platform === 'win32' ? '\\' : '/';
  return `${dir.replace(/[\\/]+$/, '')}${sep}${name}`;
}

/** "/Users/me/Downloads" -> "~/Downloads" style shortening for display. */
export function shortPath(full: string): string {
  const home = full.match(/^(\/Users\/[^/]+|\/home\/[^/]+|[A-Za-z]:\\Users\\[^\\]+)/);
  return home ? `~${full.slice(home[0].length)}` : full;
}

export function fileName(full: string): string {
  return full.split(/[\\/]/).pop() ?? full;
}
