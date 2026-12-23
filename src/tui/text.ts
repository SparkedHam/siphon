// Width-aware string helpers. Every row on screen is cut to an exact cell width here, so a long
// title or a CJK character can never push a line past the edge of the terminal.

const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

export const ELLIPSIS = '…';

const WIDE_RANGES: [number, number][] = [
  [0x1100, 0x115f],
  [0x231a, 0x231b],
  [0x2e80, 0x303e],
  [0x3041, 0x33ff],
  [0x3400, 0x4dbf],
  [0x4e00, 0x9fff],
  [0xa000, 0xa4cf],
  [0xa960, 0xa97f],
  [0xac00, 0xd7a3],
  [0xf900, 0xfaff],
  [0xfe30, 0xfe4f],
  [0xff00, 0xff60],
  [0xffe0, 0xffe6],
  [0x1f004, 0x1f004],
  [0x1f0cf, 0x1f0cf],
  [0x1f18e, 0x1f18e],
  [0x1f191, 0x1f19a],
  [0x1f1e6, 0x1f1ff],
  [0x1f200, 0x1f64f],
  [0x1f680, 0x1f6ff],
  [0x1f900, 0x1f9ff],
  [0x1fa70, 0x1faff],
  [0x20000, 0x3fffd],
];

const ZERO_RANGES: [number, number][] = [
  [0x0300, 0x036f],
  [0x0483, 0x0489],
  [0x0591, 0x05bd],
  [0x0610, 0x061a],
  [0x064b, 0x065f],
  [0x1ab0, 0x1aff],
  [0x1dc0, 0x1dff],
  [0x200b, 0x200f],
  [0x2028, 0x202e],
  [0x2060, 0x2064],
  [0x20d0, 0x20ff],
  [0xfe00, 0xfe0f],
  [0xfe20, 0xfe2f],
  [0xfeff, 0xfeff],
  [0xe0100, 0xe01ef],
];

const inRanges = (cp: number, ranges: [number, number][]) => ranges.some(([lo, hi]) => cp >= lo && cp <= hi);

function codePointWidth(cp: number): number {
  if (cp < 0x20 || (cp >= 0x7f && cp < 0xa0)) return 0;
  if (cp < 0x300) return 1;
  if (inRanges(cp, ZERO_RANGES)) return 0;
  return inRanges(cp, WIDE_RANGES) ? 2 : 1;
}

function graphemeWidth(grapheme: string): number {
  // An emoji presentation selector makes the whole cluster two cells wide.
  if (grapheme.length > 1 && grapheme.includes('\ufe0f')) return 2;
  return codePointWidth(grapheme.codePointAt(0) ?? 0);
}

const isAscii = (text: string) => /^[\x20-\x7e]*$/.test(text);

export function graphemes(text: string): string[] {
  if (isAscii(text)) return text.split('');
  return Array.from(segmenter.segment(text), (s) => s.segment);
}

/** Number of terminal cells the text occupies. */
export function width(text: string): number {
  if (isAscii(text)) return text.length;
  let total = 0;
  for (const g of graphemes(text)) total += graphemeWidth(g);
  return total;
}

/** Makes text safe for a single row: no newlines, tabs, escape codes or other control characters. */
export function clean(text: string | undefined | null): string {
  if (!text) return '';
  return text
    // eslint-disable-next-line no-control-regex
    .replace(/\u001b\[[0-9;?]*[ -/]*[@-~]/g, '')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f-\u009f]+/g, ' ')
    .replace(/ {2,}/g, ' ')
    .trim();
}

function takeCells(parts: string[], cells: number): string {
  let used = 0;
  let out = '';
  for (const g of parts) {
    const w = graphemeWidth(g);
    if (used + w > cells) break;
    used += w;
    out += g;
  }
  return out;
}

/** Cuts text to at most `cells` cells, ending in an ellipsis when something was dropped. */
export function truncate(text: string, cells: number): string {
  if (cells <= 0) return '';
  if (width(text) <= cells) return text;
  if (cells === 1) return ELLIPSIS;
  return takeCells(graphemes(text), cells - 1).trimEnd() + ELLIPSIS;
}

/** Keeps the end of the text, which is the part that matters for a URL being typed. */
export function truncateStart(text: string, cells: number): string {
  if (cells <= 0) return '';
  if (width(text) <= cells) return text;
  if (cells === 1) return ELLIPSIS;
  const tail = takeCells(graphemes(text).reverse(), cells - 1);
  return ELLIPSIS + graphemes(tail).reverse().join('');
}

/** Keeps both ends, which is the part that matters for a file path. */
export function truncateMiddle(text: string, cells: number): string {
  if (cells <= 0) return '';
  if (width(text) <= cells) return text;
  if (cells < 8) return truncate(text, cells);
  const parts = graphemes(text);
  const tailCells = Math.ceil((cells - 1) * 0.6);
  const headCells = cells - 1 - tailCells;
  const tail = graphemes(takeCells([...parts].reverse(), tailCells)).reverse().join('');
  return takeCells(parts, headCells) + ELLIPSIS + tail;
}

export function padEnd(text: string, cells: number): string {
  const gap = cells - width(text);
  return gap > 0 ? text + ' '.repeat(gap) : text;
}

export function padStart(text: string, cells: number): string {
  const gap = cells - width(text);
  return gap > 0 ? ' '.repeat(gap) + text : text;
}

/** Exactly `cells` wide: truncated or padded on the right. */
export function fit(text: string, cells: number): string {
  return padEnd(truncate(text, cells), cells);
}

/** Exactly `cells` wide, right-aligned. */
export function fitRight(text: string, cells: number): string {
  return padStart(truncate(text, cells), cells);
}

/** Breaks text into lines of at most `cells` cells, preferring spaces, up to `maxLines` lines. */
export function wrapLines(text: string, cells: number, maxLines = Infinity): string[] {
  if (cells <= 0 || maxLines <= 0) return [];
  const lines: string[] = [];
  let rest = text;
  while (rest) {
    if (width(rest) <= cells) {
      lines.push(rest);
      break;
    }
    if (lines.length === maxLines - 1) {
      lines.push(truncate(rest, cells));
      break;
    }
    let chunk = takeCells(graphemes(rest), cells);
    const space = chunk.lastIndexOf(' ');
    if (space > cells * 0.5) chunk = chunk.slice(0, space);
    lines.push(chunk);
    rest = rest.slice(chunk.length).replace(/^ /, '');
  }
  return lines;
}

/** Shortens the home directory to "~" for display. */
export function tildify(file: string, home: string): string {
  if (!home || !file) return file;
  if (file === home) return '~';
  const sep = file.includes('\\') && !file.includes('/') ? '\\' : '/';
  return file.startsWith(home + sep) ? `~${file.slice(home.length)}` : file;
}

export function plural(count: number, one: string, many = `${one}s`): string {
  return `${count} ${count === 1 ? one : many}`;
}
