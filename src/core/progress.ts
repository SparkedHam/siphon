// yt-dlp is told to print machine-readable lines with this prefix; everything else is log text.

export const MARK = 'SIPHON';

/** Tries per job, counting the first, before a temporary failure is shown as an error. */
export const MAX_ATTEMPTS = 3;

/** Flags that make yt-dlp's output parseable. Titles and paths go last because they may contain "|". */
export function plumbingArgs(): string[] {
  const dl = [
    'dl',
    '%(progress.status)s',
    '%(progress.downloaded_bytes)s',
    '%(progress.total_bytes)s',
    '%(progress.total_bytes_estimate)s',
    '%(progress.speed)s',
    '%(progress.eta)s',
    '%(progress.fragment_index)s',
    '%(progress.fragment_count)s',
    '%(info.format_id)s',
  ].join('|');
  return [
    '--newline',
    '--no-colors',
    '--progress',
    '--no-quiet',
    '--progress-template',
    `download:${MARK}|${dl}`,
    '--progress-template',
    `postprocess:${MARK}|pp|%(progress.status)s|%(progress.postprocessor)s`,
    '--print',
    `before_dl:${MARK}|item|%(id)s|%(playlist_index)s|%(n_entries)s|%(duration)s|%(title)s`,
    '--print',
    `after_move:${MARK}|file|%(filepath)s`,
  ];
}

export type LineEvent =
  | {
      type: 'download';
      status: string;
      downloaded: number;
      total: number | null;
      speed: number | null;
      eta: number | null;
      fragmentIndex: number | null;
      fragmentCount: number | null;
      formatId: string;
    }
  | { type: 'postprocess'; status: string; name: string }
  | { type: 'item'; id: string; index: number | null; count: number | null; duration: number | null; title: string }
  | { type: 'file'; path: string }
  | { type: 'formats'; count: number }
  | { type: 'skipped'; reason: 'exists' | 'archive' }
  | { type: 'log'; level: 'info' | 'warning' | 'error'; text: string };

function num(value: string | undefined): number | null {
  if (value == null || value === 'NA' || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

export function parseLine(raw: string): LineEvent | null {
  const line = raw.replace(/\r$/, '');
  if (!line.trim()) return null;

  if (line.startsWith(`${MARK}|`)) {
    const parts = line.split('|');
    const kind = parts[1];
    if (kind === 'dl') {
      return {
        type: 'download',
        status: parts[2] ?? '',
        downloaded: num(parts[3]) ?? 0,
        total: num(parts[4]) ?? num(parts[5]),
        speed: num(parts[6]),
        eta: num(parts[7]),
        fragmentIndex: num(parts[8]),
        fragmentCount: num(parts[9]),
        formatId: parts.slice(10).join('|'),
      };
    }
    if (kind === 'pp') return { type: 'postprocess', status: parts[2] ?? '', name: parts[3] ?? '' };
    if (kind === 'item') {
      return {
        type: 'item',
        id: parts[2] ?? '',
        index: num(parts[3]),
        count: num(parts[4]),
        duration: num(parts[5]),
        title: parts.slice(6).join('|'),
      };
    }
    if (kind === 'file') return { type: 'file', path: parts.slice(2).join('|') };
    return null;
  }

  const formats = line.match(/^\[info\] .*Downloading \d+ format\(s\): (.+)$/);
  if (formats) return { type: 'formats', count: formats[1].split('+').length };
  if (/has already been downloaded/.test(line)) return { type: 'skipped', reason: 'exists' };
  if (/has already been recorded in the archive/.test(line)) return { type: 'skipped', reason: 'archive' };

  if (line.startsWith('ERROR:')) return { type: 'log', level: 'error', text: line.slice(6).trim() };
  if (line.startsWith('WARNING:')) return { type: 'log', level: 'warning', text: line.slice(8).trim() };
  return { type: 'log', level: 'info', text: line };
}

const PHASES: Record<string, string> = {
  Merger: 'Merging video and audio',
  ExtractAudio: 'Extracting audio',
  VideoRemuxer: 'Remuxing',
  VideoConvertor: 'Converting video',
  Metadata: 'Writing metadata',
  EmbedThumbnail: 'Embedding thumbnail',
  EmbedSubtitle: 'Embedding subtitles',
  SubtitlesConvertor: 'Converting subtitles',
  ThumbnailsConvertor: 'Converting thumbnail',
  SponsorBlock: 'Looking up SponsorBlock segments',
  ModifyChapters: 'Cutting segments',
  SplitChapters: 'Splitting chapters',
  MoveFiles: 'Finishing',
  FixupM3u8: 'Fixing container',
  FixupM4a: 'Fixing container',
  FixupStretched: 'Fixing aspect ratio',
  FixupTimestamp: 'Fixing timestamps',
  FixupDuration: 'Fixing duration',
};

export function phaseLabel(postprocessor: string): string {
  return PHASES[postprocessor] ?? postprocessor.replace(/([a-z])([A-Z])/g, '$1 $2');
}

/** Turns yt-dlp's wording into something a person can act on, keeping the original when unsure. */
export function friendlyError(message: string): string {
  const text = message.replace(/^\[[^\]]+\]\s*/, '').replace(/^[\w-]{6,}:\s*/, '');
  if (/Sign in to confirm|cookies-from-browser|Use --cookies/i.test(message)) {
    return 'This site wants you signed in. Choose your browser under Advanced, Cookies, then try again.';
  }
  if (/ffmpeg (is )?not (found|installed)|ffprobe and ffmpeg not found/i.test(message)) {
    return 'ffmpeg is needed for this download. Install it from Settings, Tools.';
  }
  if (/Unsupported URL/i.test(message)) return 'This link is not supported by yt-dlp.';
  if (/Requested format is not available/i.test(message)) return 'That format is not available for this video. Pick another quality or format.';
  if (/HTTP Error 403/i.test(message)) {
    return 'The site refused the download (HTTP 403). This is often temporary: try again, and if it keeps happening, update yt-dlp in Settings.';
  }
  if (/HTTP Error 429/i.test(message)) return 'The site is rate limiting requests (HTTP 429). Wait a while or lower the speed.';
  if (/getaddrinfo|Temporary failure in name resolution|Network is unreachable|timed out/i.test(message)) {
    return `Network problem: ${text}`;
  }
  return text;
}
