// Colours and glyphs. Colour is always backed by a word or a marker, and NO_COLOR turns it off.

import type { JobStatus } from '../core/types';

const env = process.env;

/** https://no-color.org: any non-empty value disables colour. */
export const noColor = !!env.NO_COLOR;

/** No text attributes at all (bold, inverse): the cursor has to be a visible character instead. */
export const plainText = env.FORCE_COLOR === '0' || env.TERM === 'dumb';

const c = (name: string): string | undefined => (noColor ? undefined : name);

export const colors = {
  accent: c('cyan'),
  ok: c('green'),
  warn: c('yellow'),
  bad: c('red'),
  muted: c('gray'),
};

// Box-drawing and block characters that exist in the classic Windows console fonts.
export const glyph = {
  rule: '─',
  barFull: '█',
  barEmpty: '░',
  marker: '>',
  cursor: '█',
  dot: '·',
  on: '[x]',
  off: '[ ]',
};

export const SPINNER_FRAMES = ['|', '/', '-', '\\'];

export const STATUS: Record<JobStatus, { label: string; color: string | undefined }> = {
  queued: { label: 'Queued', color: undefined },
  running: { label: 'Running', color: colors.accent },
  processing: { label: 'Finishing', color: colors.accent },
  paused: { label: 'Paused', color: colors.warn },
  completed: { label: 'Done', color: colors.ok },
  error: { label: 'Failed', color: colors.bad },
  canceled: { label: 'Canceled', color: colors.muted },
};

export function progressBar(fraction: number | null, cells: number): { full: string; empty: string } {
  const f = fraction == null || !Number.isFinite(fraction) ? 0 : Math.max(0, Math.min(1, fraction));
  const filled = Math.round(f * cells);
  return { full: glyph.barFull.repeat(filled), empty: glyph.barEmpty.repeat(Math.max(0, cells - filled)) };
}
