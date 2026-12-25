import { describe, expect, it } from 'vitest';
import type { Key } from 'ink';
import { defaultOptions } from '../src/core/options';
import type { HistoryEntry, Job, JsRuntimeInfo } from '../src/core/types';
import { helpText, parseArgs } from '../src/tui/args';
import { packHints } from '../src/tui/components/Frame';
import { segsWidth } from '../src/tui/components/Line';
import { singleLine, viewport, wordLeft, wordRight } from '../src/tui/components/TextInput';
import { clampOffset, moveIndex } from '../src/tui/hooks/useListNav';
import { coveredOptionKeys, optionFields } from '../src/tui/options/fields';
import { filterHistory } from '../src/tui/screens/HistoryScreen';
import { jobRows, progressText } from '../src/tui/screens/jobRows';
import { sortFormats } from '../src/tui/screens/new/FormatTable';
import { applyRange } from '../src/tui/screens/new/PlaylistStep';
import { linksIn } from '../src/tui/screens/new/UrlStep';
import { qualityChoices } from '../src/tui/screens/new/VideoStep';
import { runtimeChoices, runtimeNotice } from '../src/tui/screens/ToolsScreen';
import { clean, fit, fitRight, truncate, truncateMiddle, truncateStart, width, wrapLines } from '../src/tui/text';

const key = (patch: Partial<Key> = {}): Key => ({
  upArrow: false,
  downArrow: false,
  leftArrow: false,
  rightArrow: false,
  pageDown: false,
  pageUp: false,
  home: false,
  end: false,
  return: false,
  escape: false,
  ctrl: false,
  shift: false,
  tab: false,
  backspace: false,
  delete: false,
  meta: false,
  super: false,
  hyper: false,
  capsLock: false,
  numLock: false,
  ...patch,
});

const job = (patch: Partial<Job> = {}): Job => ({
  id: 'a',
  url: 'https://example.com/watch?v=1',
  options: defaultOptions('/dl'),
  status: 'running',
  progress: { percent: 0.52, downloadedBytes: 4.1 * 1024 * 1024, totalBytes: 8 * 1024 * 1024, speed: 300 * 1024, eta: 18, stream: 1, streamCount: 2 },
  phase: 'Downloading',
  files: [],
  addedAt: 0,
  title: 'A very long title that will certainly not fit in a narrow terminal window at all',
  summary: '1080p · MP4',
  ...patch,
});

describe('text helpers', () => {
  it('measures wide and combining characters', () => {
    expect(width('abc')).toBe(3);
    expect(width('日本語')).toBe(6);
    expect(width('e\u0301')).toBe(1);
    expect(width('👀')).toBe(2);
  });

  it('truncates to an exact cell count', () => {
    expect(truncate('hello world', 8)).toBe('hello w…');
    expect(width(truncate('日本語のタイトル', 7))).toBeLessThanOrEqual(7);
    expect(truncate('short', 10)).toBe('short');
    expect(truncate('anything', 0)).toBe('');
    expect(truncateStart('https://example.com/watch', 10)).toBe('…com/watch');
    expect(width(truncateMiddle('/a/very/long/path/to/some/file.mp4', 20))).toBe(20);
    expect(truncateMiddle('/a/very/long/path/to/some/file.mp4', 20).endsWith('file.mp4')).toBe(true);
  });

  it('pads to an exact width', () => {
    expect(fit('ab', 5)).toBe('ab   ');
    expect(fitRight('ab', 5)).toBe('   ab');
    expect(width(fit('日本語のタイトル', 9))).toBe(9);
  });

  it('strips control characters and escape codes from titles', () => {
    expect(clean('line one\nline two\ttabbed')).toBe('line one line two tabbed');
    expect(clean('\u001b[31mred\u001b[0m')).toBe('red');
    expect(clean(undefined)).toBe('');
  });

  it('wraps without exceeding the width or the line limit', () => {
    const lines = wrapLines('yt-dlp -f bv*+ba/b --merge-output-format mp4 --remux-video mp4 -P /downloads -o template', 30, 2);
    expect(lines).toHaveLength(2);
    for (const line of lines) expect(width(line)).toBeLessThanOrEqual(30);
    expect(lines[1].endsWith('…')).toBe(true);
    expect(wrapLines('', 10)).toEqual([]);
  });
});

describe('text input helpers', () => {
  it('turns pasted lines into one line', () => {
    expect(singleLine('https://a.example/1\r\nhttps://a.example/2\n')).toBe('https://a.example/1 https://a.example/2 ');
  });

  it('moves by word', () => {
    const parts = 'one two  three'.split('');
    expect(wordLeft(parts, parts.length)).toBe(9);
    expect(wordLeft(parts, 9)).toBe(4);
    expect(wordRight(parts, 0)).toBe(3);
    expect(wordRight(parts, 3)).toBe(7);
  });

  it('scrolls so the cursor stays inside the box', () => {
    const parts = 'abcdefghijklmnopqrstuvwxyz'.split('');
    expect(viewport(parts, 5, 0, 10)).toBe(0);
    const start = viewport(parts, 26, 0, 10);
    expect(26 - start).toBeLessThanOrEqual(8);
    expect(viewport(parts, 3, 12, 10)).toBe(3);
  });
});

describe('list navigation', () => {
  it('moves with arrows and with j/k, and stops at the ends', () => {
    expect(moveIndex(0, 5, 3, '', key({ downArrow: true }))).toBe(1);
    expect(moveIndex(0, 5, 3, 'j', key())).toBe(1);
    expect(moveIndex(0, 5, 3, 'k', key())).toBe(0);
    expect(moveIndex(4, 5, 3, '', key({ downArrow: true }))).toBe(4);
    expect(moveIndex(1, 5, 3, 'G', key())).toBe(4);
    expect(moveIndex(1, 50, 10, '', key({ pageDown: true }))).toBe(11);
    expect(moveIndex(1, 5, 3, 'x', key())).toBeNull();
  });

  it('leaves letters alone while a filter box is being typed in', () => {
    expect(moveIndex(0, 5, 3, 'j', key(), false)).toBeNull();
    expect(moveIndex(0, 5, 3, '', key({ downArrow: true }), false)).toBe(1);
  });

  it('keeps the selection inside the window', () => {
    expect(clampOffset(0, 7, 20, 5)).toBe(3);
    expect(clampOffset(10, 2, 20, 5)).toBe(2);
    expect(clampOffset(18, 19, 20, 5)).toBe(15);
    expect(clampOffset(4, 0, 2, 5)).toBe(0);
  });
});

describe('footer hints', () => {
  it('packs into at most two rows that fit', () => {
    const hints = Array.from({ length: 12 }, (_, i) => ({ keys: `k${i}`, label: `Action number ${i}` }));
    const lines = packHints(hints, 78);
    expect(lines.length).toBeLessThanOrEqual(2);
    for (const line of lines) {
      const used = line.reduce((sum, h, i) => sum + (i ? 3 : 0) + h.keys.length + 1 + h.label.length, 0);
      expect(used).toBeLessThanOrEqual(78);
    }
  });
});

describe('command line', () => {
  it('recognises help and version before anything else', () => {
    expect(parseArgs(['--help'])).toEqual({ kind: 'help' });
    expect(parseArgs(['https://example.com/a', '-h'])).toEqual({ kind: 'help' });
    expect(parseArgs(['--version'])).toEqual({ kind: 'version' });
    expect(helpText('1.2.3')).toContain('Siphon 1.2.3');
  });

  it('collects links and rejects anything else', () => {
    expect(parseArgs([])).toEqual({ kind: 'run', urls: [] });
    expect(parseArgs(['https://example.com/a', 'https://example.com/b', 'https://example.com/a'])).toEqual({
      kind: 'run',
      urls: ['https://example.com/a', 'https://example.com/b'],
    });
    expect(parseArgs(['youtube.com/watch?v=abc'])).toEqual({ kind: 'run', urls: ['https://youtube.com/watch?v=abc'] });
    expect(parseArgs(['--nope']).kind).toBe('error');
    expect(parseArgs(['not a link']).kind).toBe('error');
  });

  it('accepts --tui, which the Linux launcher acts on, and does nothing with it', () => {
    expect(parseArgs(['--tui'])).toEqual({ kind: 'run', urls: [] });
    expect(parseArgs(['--tui', 'https://example.com/a'])).toEqual({ kind: 'run', urls: ['https://example.com/a'] });
    expect(parseArgs(['--tui', '--version'])).toEqual({ kind: 'version' });
    expect(parseArgs(['--', '--tui']).kind).toBe('error');
  });
});

describe('options editor', () => {
  it('has a row for every download option', () => {
    const options = defaultOptions('/dl');
    const covered = new Set(coveredOptionKeys(optionFields(options, () => undefined)));
    const missing = Object.keys(options).filter((k) => !covered.has(k));
    expect(missing).toEqual([]);
  });

  it('writes changes back as patches', () => {
    const options = defaultOptions('/dl');
    const patches: object[] = [];
    const fields = optionFields(options, (p) => patches.push(p));
    for (const field of fields) {
      if (field.kind === 'toggle' && field.key === 'subsEnabled') field.set(true);
      if (field.kind === 'select' && field.key === 'container') field.set('mkv');
      if (field.kind === 'select' && field.key === 'concurrentFragments') field.set('8');
      if (field.kind === 'text' && field.key === 'rateLimit') field.set('300K');
      if (field.kind === 'multi' && field.key === 'sponsorBlockCategories') field.set(['sponsor', 'intro']);
    }
    expect(patches).toEqual([{ container: 'mkv' }, { subsEnabled: true }, { sponsorBlockCategories: ['sponsor', 'intro'] }, { rateLimit: '300K' }, { concurrentFragments: 8 }]);
  });

  it('keeps an unusual stored value selectable', () => {
    const fields = optionFields({ ...defaultOptions('/dl'), quality: '1088' as never, concurrentFragments: 3 }, () => undefined);
    const quality = fields.find((f) => f.kind === 'select' && f.key === 'quality');
    const fragments = fields.find((f) => f.kind === 'select' && f.key === 'concurrentFragments');
    expect(quality?.kind === 'select' && quality.choices.some((c) => c.value === '1088')).toBe(true);
    expect(fragments?.kind === 'select' && fragments.choices.some((c) => c.value === '3')).toBe(true);
  });
});

describe('queue rows', () => {
  const ctx = { home: '/home/me', canRun: true };

  it('never exceed the width, at 80 columns or wider', () => {
    const states: Partial<Job>[] = [
      {},
      { status: 'processing', phase: 'Merging video and audio' },
      { status: 'queued', progress: job().progress },
      { status: 'paused' },
      { status: 'completed', filePath: '/home/me/Downloads/A very long title that will certainly not fit [abc123].mp4' },
      { status: 'error', error: 'This site wants you signed in. Choose your browser under Advanced, Cookies, then try again.' },
      { status: 'canceled' },
      { title: '日本語のとても長いタイトルがここに入りますので切り詰められるはずです、それでも長い' },
      { title: undefined, summary: undefined },
    ];
    for (const cells of [58, 78, 118, 198]) {
      for (const state of states) {
        for (const row of jobRows(job(state), cells, true, ctx)) expect(segsWidth(row)).toBeLessThanOrEqual(cells);
      }
    }
  });

  it('show the status as a word, with progress, speed and time left', () => {
    const [first, second] = jobRows(job(), 118, false, ctx);
    const text = (row: typeof first) => row.map((s) => (typeof s === 'string' ? s : s ? s.text : '')).join('');
    expect(text(first)).toContain('Running');
    expect(text(first)).toContain('1080p · MP4');
    expect(text(second)).toContain('52%');
    expect(text(second)).toContain('Downloading part 1 of 2');
    expect(text(second)).toContain('4.10 MB of 8.00 MB');
    expect(text(second)).toContain('300 KB/s');
    expect(text(second)).toContain('18s left');
  });

  it('name the phase while finishing', () => {
    expect(progressText(job({ status: 'processing', phase: 'Merging video and audio' }))).toBe('Merging video and audio');
  });

  it('say when a download is being tried again automatically', () => {
    const [first, second] = jobRows(job({ status: 'queued', attempt: 2 }), 118, false, ctx);
    const text = (row: typeof first) => row.map((s) => (typeof s === 'string' ? s : s ? s.text : '')).join('');
    expect(text(first)).toContain('Retrying');
    expect(text(second)).toContain('Trying again (attempt 2 of 3)');
    expect(progressText(job({ attempt: 3 }))).toContain('Attempt 3 of 3');
  });

  it('explain a queue that cannot start', () => {
    const [, second] = jobRows(job({ status: 'queued' }), 118, false, { home: '', canRun: false });
    expect(second.map((s) => (typeof s === 'string' ? s : s ? s.text : '')).join('')).toContain('yt-dlp is not installed');
  });
});

describe('new download', () => {
  it('finds links in pasted text, one per line or space separated', () => {
    expect(linksIn('https://a.example/1\nhttps://a.example/2 https://a.example/3')).toHaveLength(3);
    expect(linksIn('  youtu.be/abc  ')).toEqual(['https://youtu.be/abc']);
    expect(linksIn('hello there')).toEqual([]);
  });

  it('offers only the sizes the video has, plus Best and Smallest', () => {
    const choices = qualityChoices([2160, 1080, 720], 'best');
    expect(choices.map((c) => c.value)).toEqual(['best', '2160', '1080', '720', 'worst']);
  });

  it('keeps a saved quality the video lacks, and says what happens', () => {
    const choices = qualityChoices([720, 360], '1080');
    expect(choices.map((c) => c.value)).toEqual(['best', '1080', '720', '360', 'worst']);
    expect(choices[1].label).toContain('not offered');
    expect(choices[1].hint).toContain('720p');
  });

  it('applies a range of ticks', () => {
    expect([...applyRange(new Set([0]), 5, 2, true)].sort()).toEqual([0, 2, 3, 4, 5]);
    expect([...applyRange(new Set([0, 1, 2, 3]), 1, 2, false)].sort()).toEqual([0, 3]);
  });

  it('lists video formats tallest first, then audio', () => {
    const formats = [
      { id: 'a', ext: 'm4a', hasVideo: false, hasAudio: true, abr: 128 },
      { id: 'v720', ext: 'mp4', hasVideo: true, hasAudio: false, height: 720, tbr: 2000 },
      { id: 'v1080', ext: 'mp4', hasVideo: true, hasAudio: false, height: 1080, tbr: 4000 },
      { id: 'b', ext: 'webm', hasVideo: false, hasAudio: true, abr: 160 },
    ];
    expect(sortFormats(formats, false).map((f) => f.id)).toEqual(['v1080', 'v720', 'b', 'a']);
    expect(sortFormats(formats, true).map((f) => f.id)).toEqual(['b', 'a']);
  });
});

describe('history filter', () => {
  const entry = (patch: Partial<HistoryEntry>): HistoryEntry => ({ id: 'x', url: 'https://example.com/1', files: [], mode: 'video', finishedAt: 0, options: defaultOptions('/dl'), ...patch });
  const entries = [entry({ id: '1', title: 'Big Buck Bunny', uploader: 'Blender' }), entry({ id: '2', title: 'Sintel', filePath: '/dl/Sintel [abc].mkv' })];

  it('matches every word, in any field, ignoring case', () => {
    expect(filterHistory(entries, 'bunny blender').map((e) => e.id)).toEqual(['1']);
    expect(filterHistory(entries, 'MKV').map((e) => e.id)).toEqual(['2']);
    expect(filterHistory(entries, '  ')).toHaveLength(2);
    expect(filterHistory(entries, 'nothing')).toEqual([]);
  });
});

describe('JavaScript runtime', () => {
  const runtime = (patch: Partial<JsRuntimeInfo>): JsRuntimeInfo => ({
    kind: 'node',
    path: '/usr/bin/node',
    source: 'system',
    version: '22.0.0',
    requested: 'auto',
    fellBack: false,
    available: { node: '/usr/bin/node', builtin: '/usr/bin/node' },
    ...patch,
  });

  it('marks the runtimes this computer does not have', () => {
    const choices = runtimeChoices(runtime({}));
    expect(choices.map((c) => c.value)).toEqual(['auto', 'deno', 'node', 'bun', 'quickjs', 'builtin', 'none']);
    expect(choices.find((c) => c.value === 'bun')?.label).toBe('Bun (not found)');
    expect(choices.find((c) => c.value === 'node')?.label).toBe('Node.js');
    expect(choices.find((c) => c.value === 'builtin')?.label).toBe('Built in');
  });

  it('does not call a runtime missing when its path was typed in', () => {
    const choices = runtimeChoices(runtime({ kind: 'bun', requested: 'bun', source: 'custom', path: '/opt/tools/bun' }));
    expect(choices.find((c) => c.value === 'bun')).toMatchObject({ label: 'Bun', hint: '/opt/tools/bun' });
    expect(choices.find((c) => c.value === 'deno')?.label).toBe('Deno (not found)');
  });

  it('says plainly when the chosen runtime is missing and another is used', () => {
    const notice = runtimeNotice(runtime({ requested: 'bun', fellBack: true }));
    expect(notice?.text).toContain('Bun was not found');
    expect(notice?.text).toContain('Node.js is used instead');
  });

  it('warns that YouTube loses formats without a runtime', () => {
    expect(runtimeNotice(runtime({ kind: 'none', path: null, requested: 'none' }))?.text).toContain('YouTube will be missing formats');
    expect(runtimeNotice(runtime({ kind: 'none', path: null, available: {} }))?.text).toContain('YouTube will be missing formats');
    expect(runtimeNotice(runtime({}))).toBeNull();
  });
});
