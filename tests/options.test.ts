import { describe, expect, it } from 'vitest';
import { applyPreset, buildArgs, BUILTIN_PRESETS, commandPreview, defaultOptions, splitArgs, summarizeOptions } from '../src/core/options';
import type { DownloadOptions } from '../src/core/types';

const opts = (patch: Partial<DownloadOptions> = {}): DownloadOptions => ({ ...defaultOptions('/dl'), ...patch });
const pair = (args: string[], flag: string) => {
  const i = args.indexOf(flag);
  return i === -1 ? undefined : args[i + 1];
};

describe('buildArgs: video', () => {
  it('defaults to best video and audio merged into mp4', () => {
    const args = buildArgs(opts());
    expect(pair(args, '-f')).toBe('bv*+ba/b');
    expect(args).not.toContain('-S');
    expect(pair(args, '--merge-output-format')).toBe('mp4');
    expect(pair(args, '--remux-video')).toBe('mp4');
    expect(pair(args, '-P')).toBe('/dl');
  });

  it('sorts by resolution first, then codec', () => {
    const args = buildArgs(opts({ quality: '1080', videoCodec: 'h264', audioCodec: 'aac', maxFps: '30' }));
    expect(pair(args, '-S')).toBe('res:1080,fps:30,vcodec:h264,acodec:aac');
  });

  it('steers webm toward codecs the container can hold', () => {
    const args = buildArgs(opts({ container: 'webm', videoCodec: 'h264', embedThumbnail: true }));
    expect(pair(args, '-S')).toBe('vcodec:vp9,acodec:opus');
    expect(args).not.toContain('--embed-thumbnail');
  });

  it('asks for the smallest file by sorting ascending', () => {
    const args = buildArgs(opts({ quality: 'worst', videoCodec: 'h264' }));
    expect(pair(args, '-f')).toBe('bv*+ba/b');
    expect(pair(args, '-S')).toBe('+size,+br,+res,+fps');
  });

  it('uses exact format ids when picked, with a fallback', () => {
    expect(pair(buildArgs(opts({ formatVideoId: '137', formatAudioId: '140', quality: '720' })), '-f')).toBe('137+140/137');
    expect(pair(buildArgs(opts({ formatVideoId: '137' })), '-f')).toBe('137+ba/137');
  });

  it('lets a raw format expression win', () => {
    const args = buildArgs(opts({ customFormat: 'b[height<=480]', formatVideoId: '137', quality: '1080' }));
    expect(pair(args, '-f')).toBe('b[height<=480]');
    expect(args).not.toContain('-S');
  });

  it('recodes instead of remuxing on request', () => {
    const args = buildArgs(opts({ recode: true }));
    expect(pair(args, '--recode-video')).toBe('mp4');
    expect(args).not.toContain('--remux-video');
  });

  it('leaves the container alone on auto', () => {
    const args = buildArgs(opts({ container: 'auto' }));
    expect(args).not.toContain('--merge-output-format');
    expect(args).not.toContain('--remux-video');
  });
});

describe('buildArgs: audio', () => {
  it('extracts and converts', () => {
    const args = buildArgs(opts({ mode: 'audio', audioFormat: 'mp3', audioQuality: '320K' }));
    expect(pair(args, '-f')).toBe('ba/b');
    expect(args).toContain('-x');
    expect(pair(args, '--audio-format')).toBe('mp3');
    expect(pair(args, '--audio-quality')).toBe('320K');
    expect(args).not.toContain('--merge-output-format');
    expect(args).not.toContain('--embed-chapters');
  });

  it('keeps the original stream untouched', () => {
    const args = buildArgs(opts({ mode: 'audio', audioFormat: 'best', audioQuality: '0' }));
    expect(args).toContain('-x');
    expect(args).not.toContain('--audio-format');
    expect(args).not.toContain('--audio-quality');
  });
});

describe('buildArgs: everything else', () => {
  it('maps subtitles, sponsorblock, trimming, network and cookies', () => {
    const args = buildArgs(
      opts({
        subsEnabled: true,
        subsAuto: true,
        subsLangs: 'en.*, es',
        subsFormat: 'srt',
        sponsorBlockMode: 'remove',
        sponsorBlockCategories: ['sponsor', 'intro'],
        timeStart: '1:30',
        forceKeyframes: true,
        rateLimit: '2M',
        proxy: 'socks5://127.0.0.1:9050',
        forceIp: '4',
        cookiesFromBrowser: 'firefox',
        useArchive: true,
        overwrite: 'skip',
        extraArgs: '--geo-bypass-country US --match-filter "duration > 60"',
      }),
      { archivePath: '/data/archive.txt' },
    );
    expect(args).toContain('--write-subs');
    expect(args).toContain('--write-auto-subs');
    expect(pair(args, '--sub-langs')).toBe('en.*,es');
    expect(pair(args, '--convert-subs')).toBe('srt');
    expect(args).toContain('--embed-subs');
    expect(pair(args, '--sponsorblock-remove')).toBe('sponsor,intro');
    expect(pair(args, '--download-sections')).toBe('*1:30-inf');
    expect(args).toContain('--force-keyframes-at-cuts');
    expect(pair(args, '--limit-rate')).toBe('2M');
    expect(pair(args, '--proxy')).toBe('socks5://127.0.0.1:9050');
    expect(args).toContain('--force-ipv4');
    expect(pair(args, '--cookies-from-browser')).toBe('firefox');
    expect(pair(args, '--download-archive')).toBe('/data/archive.txt');
    expect(args).toContain('--no-overwrites');
    expect(pair(args, '--match-filter')).toBe('duration > 60');
    expect(args.slice(-4)).toEqual(['--geo-bypass-country', 'US', '--match-filter', 'duration > 60']);
  });

  it('skips the archive flag without a path', () => {
    expect(buildArgs(opts({ useArchive: true }))).not.toContain('--download-archive');
  });
});

describe('helpers', () => {
  it('splits arguments like a shell', () => {
    expect(splitArgs(`-o "a b.%(ext)s" --x 'y z'  --flag ""`)).toEqual(['-o', 'a b.%(ext)s', '--x', 'y z', '--flag', '']);
    expect(splitArgs('   ')).toEqual([]);
  });

  it('quotes the preview so it can be pasted', () => {
    const text = commandPreview(opts({ outputDir: '/My Videos' }), 'https://example.com/watch?v=1&t=2');
    expect(text).toContain("-P '/My Videos'");
    expect(text).toContain("'https://example.com/watch?v=1&t=2'");
    expect(text.startsWith('yt-dlp -f ')).toBe(true);
  });

  it('applies a preset without losing the folder, and drops exact picks', () => {
    const base = opts({ formatVideoId: '137', outputDir: '/keep' });
    const next = applyPreset(base, BUILTIN_PRESETS.find((p) => p.id === 'builtin-mp3')!);
    expect(next.mode).toBe('audio');
    expect(next.audioQuality).toBe('320K');
    expect(next.outputDir).toBe('/keep');
    expect(next.formatVideoId).toBe('');
  });

  it('summarizes', () => {
    expect(summarizeOptions(opts({ quality: '1080', videoCodec: 'h264' }))).toBe('1080p · MP4 · H.264');
    expect(summarizeOptions(opts({ mode: 'audio', audioFormat: 'mp3', audioQuality: '320K' }))).toBe('Audio · MP3 · 320 kbps');
  });
});
