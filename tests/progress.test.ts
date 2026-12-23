import { describe, expect, it } from 'vitest';
import { extractUrls, formatBytes, formatDuration, formatEta, safeFolderName } from '../src/core/format';
import { normalizeProbe } from '../src/core/probe';
import { friendlyError, parseLine, phaseLabel } from '../src/core/progress';

describe('parseLine', () => {
  it('reads byte progress', () => {
    expect(parseLine('SIPHON|dl|downloading|1048576|4194304|NA|524288.5|6|NA|NA|137')).toEqual({
      type: 'download',
      status: 'downloading',
      downloaded: 1048576,
      total: 4194304,
      speed: 524288.5,
      eta: 6,
      fragmentIndex: null,
      fragmentCount: null,
      formatId: '137',
    });
  });

  it('falls back to the size estimate and fragments', () => {
    const e = parseLine('SIPHON|dl|downloading|7880|NA|232716.0|1087.5|NA|1|123|602');
    expect(e).toMatchObject({ total: 232716, fragmentIndex: 1, fragmentCount: 123, formatId: '602' });
  });

  it('keeps pipes inside titles and paths', () => {
    expect(parseLine('SIPHON|item|abc|NA|NA|635|A | B | C')).toEqual({ type: 'item', id: 'abc', index: null, count: null, duration: 635, title: 'A | B | C' });
    expect(parseLine('SIPHON|item|abc|3|12|NA|Third')).toMatchObject({ index: 3, count: 12, duration: null });
    expect(parseLine('SIPHON|file|/tmp/a|b.mkv\r')).toEqual({ type: 'file', path: '/tmp/a|b.mkv' });
  });

  it('recognizes post-processing, stream counts and skips', () => {
    expect(parseLine('SIPHON|pp|started|Merger')).toEqual({ type: 'postprocess', status: 'started', name: 'Merger' });
    expect(parseLine('[info] aqz: Downloading 1 format(s): 602+139-drc')).toEqual({ type: 'formats', count: 2 });
    expect(parseLine('[download] x.mp4 has already been downloaded')).toEqual({ type: 'skipped', reason: 'exists' });
    expect(parseLine('[download] abc: has already been recorded in the archive')).toEqual({ type: 'skipped', reason: 'archive' });
  });

  it('classifies log lines', () => {
    expect(parseLine('ERROR: [youtube] x: Video unavailable')).toEqual({ type: 'log', level: 'error', text: '[youtube] x: Video unavailable' });
    expect(parseLine('WARNING: slow')).toEqual({ type: 'log', level: 'warning', text: 'slow' });
    expect(parseLine('   ')).toBeNull();
  });
});

describe('messages', () => {
  it('labels post-processors', () => {
    expect(phaseLabel('Merger')).toBe('Merging video and audio');
    expect(phaseLabel('SomethingNew')).toBe('Something New');
  });

  it('rewrites common errors', () => {
    expect(friendlyError('[youtube] abcdefghijk: Sign in to confirm you\u2019re not a bot. Use --cookies-from-browser')).toMatch(/Cookies/);
    expect(friendlyError('[generic] Unsupported URL: https://example.com')).toBe('This link is not supported by yt-dlp.');
    expect(friendlyError('[youtube] aqz-KE-bpKQ: Video unavailable')).toBe('Video unavailable');
  });
});

describe('format helpers', () => {
  it('formats sizes and times', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(1536)).toBe('1.50 KB');
    expect(formatBytes(326069088)).toBe('311 MB');
    expect(formatDuration(75)).toBe('1:15');
    expect(formatDuration(3725)).toBe('1:02:05');
    expect(formatEta(200)).toBe('3m 20s');
  });

  it('finds links in pasted text', () => {
    expect(extractUrls('see https://a.example/x, and https://b.example/y?z=1\nhttps://a.example/x')).toEqual(['https://a.example/x', 'https://b.example/y?z=1']);
  });

  it('makes folder names safe', () => {
    expect(safeFolderName('My: "Mix" / 2024?. ')).toBe('My Mix 2024');
    expect(safeFolderName('???')).toBe('Playlist');
  });
});

describe('normalizeProbe', () => {
  it('normalizes a video and drops storyboards', () => {
    const r = normalizeProbe(
      {
        id: 'v1',
        title: 'Clip',
        webpage_url: 'https://e.example/v1',
        duration: 61,
        formats: [
          { format_id: 'sb0', ext: 'mhtml', vcodec: 'none', acodec: 'none', format_note: 'storyboard' },
          { format_id: '140', ext: 'm4a', vcodec: 'none', acodec: 'mp4a.40.2', abr: 129, filesize: 1000 },
          { format_id: '137', ext: 'mp4', vcodec: 'avc1.640028', acodec: 'none', height: 1080, fps: 30, filesize_approx: 5000 },
          { format_id: '22', ext: 'mp4', vcodec: 'avc1', acodec: 'mp4a', height: 720 },
          { format_id: 'direct', ext: 'mp4' },
        ],
        subtitles: { en: [], live_chat: [] },
        automatic_captions: { en: [], de: [] },
      },
      'https://e.example/v1',
    );
    expect(r.kind).toBe('video');
    if (r.kind !== 'video') return;
    expect(r.formats.map((f) => f.id)).toEqual(['140', '137', '22', 'direct']);
    expect(r.formats[1]).toMatchObject({ hasVideo: true, hasAudio: false, filesize: 5000, filesizeApprox: true });
    expect(r.formats[3]).toMatchObject({ hasVideo: true, hasAudio: true });
    expect(r.heights).toEqual([1080, 720]);
    expect(r.subtitleLangs).toEqual(['en']);
    expect(r.autoSubtitleLangs).toEqual(['en', 'de']);
  });

  it('flattens nested playlists', () => {
    const r = normalizeProbe(
      {
        _type: 'playlist',
        id: 'ch',
        title: 'Channel',
        entries: [
          { _type: 'playlist', title: 'Videos', entries: [{ id: 'a', title: 'A', url: 'https://e.example/a', duration: 10 }] },
          { id: 'b', title: 'B', url: 'https://e.example/b' },
          null,
          { id: 'no-url' },
        ],
      },
      'https://e.example/ch',
    );
    expect(r.kind).toBe('playlist');
    if (r.kind !== 'playlist') return;
    expect(r.entries.map((e) => [e.index, e.id])).toEqual([
      [1, 'a'],
      [2, 'b'],
    ]);
  });
});
