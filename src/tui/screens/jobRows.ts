// Turns a job into the two rows shown in the queue. Pure, so the layout can be tested.

import { formatBytes, formatEta, formatPercent, formatSpeed } from '../../core/format';
import { MAX_ATTEMPTS } from '../../core/progress';
import type { Job } from '../../core/types';
import { seg, spread, type SegLike } from '../components/Line';
import { clean, fit, tildify, truncate, truncateMiddle, width } from '../text';
import { colors, glyph, progressBar, STATUS } from '../theme';

const STATUS_CELLS = 10;

/** True while a job sits out the short pause before an automatic retry. */
export const isRetrying = (job: Job) => job.status === 'queued' && (job.attempt ?? 1) > 1;
const TITLE_INDENT = 2 + STATUS_CELLS;
/** The second row starts under the status word, which leaves room for speed and time left at 80 columns. */
const INDENT = 2;

export interface RowContext {
  home: string;
  /** False while yt-dlp is missing, so queued jobs can say why they are not starting. */
  canRun: boolean;
}

export function jobTitle(job: Job): string {
  return clean(job.title) || job.url;
}

/** What the job is doing, in words: phase, stream, sizes, speed and time left. */
export function progressText(job: Job): string {
  const p = job.progress;
  const parts: string[] = [];
  if ((job.attempt ?? 1) > 1) parts.push(`Attempt ${job.attempt} of ${MAX_ATTEMPTS}`);
  if (job.itemCount && job.itemCount > 1 && job.itemIndex) parts.push(`Item ${job.itemIndex} of ${job.itemCount}`);
  if (job.status === 'processing') {
    parts.push(job.phase ?? 'Finishing');
    return parts.join(` ${glyph.dot} `);
  }
  let phase = job.phase ?? 'Starting';
  if (phase === 'Downloading' && p.streamCount > 1) phase = `Downloading part ${p.stream} of ${p.streamCount}`;
  parts.push(phase);
  if (p.downloadedBytes > 0) {
    parts.push(p.totalBytes ? `${formatBytes(p.downloadedBytes)} of ${formatBytes(p.totalBytes)}` : formatBytes(p.downloadedBytes));
  }
  const speed = formatSpeed(p.speed);
  if (speed) parts.push(speed);
  const eta = formatEta(p.eta);
  if (eta) parts.push(`${eta} left`);
  return parts.join(` ${glyph.dot} `);
}

function detail(job: Job, ctx: RowContext): { text: string; color?: string; path?: boolean } {
  switch (job.status) {
    case 'queued':
      if (isRetrying(job)) return { text: `Trying again (attempt ${job.attempt} of ${MAX_ATTEMPTS}) after a temporary error`, color: colors.warn };
      return { text: ctx.canRun ? 'Waiting for a free slot' : 'Waiting: yt-dlp is not installed. Open Settings, then Tools.' };
    case 'running':
    case 'processing':
      return { text: progressText(job) };
    case 'paused':
      return { text: job.progress.downloadedBytes > 0 ? `Stopped at ${formatBytes(job.progress.downloadedBytes)}. Resume picks up where it left off.` : 'Not started. Resume to begin.' };
    case 'completed':
      if (job.filePath) return { text: `${job.note ? `${job.note} ${glyph.dot} ` : ''}${tildify(job.filePath, ctx.home)}`, path: true };
      return { text: job.note ?? 'Finished' };
    case 'error':
      return { text: clean(job.error) || 'yt-dlp failed. Open the log for details.', color: colors.bad };
    case 'canceled':
      return { text: 'Canceled. Retry starts it again.' };
  }
}

export function jobRows(job: Job, cells: number, selected: boolean, ctx: RowContext): [SegLike[], SegLike[]] {
  const status = isRetrying(job) ? { label: 'Retrying', color: colors.warn } : STATUS[job.status];
  const marker = seg(selected ? `${glyph.marker} ` : '  ', { color: colors.accent, bold: true });
  const summaryCells = Math.min(width(job.summary ?? ''), cells >= 100 ? 34 : 20);
  const summary = truncate(job.summary ?? '', summaryCells);
  const titleCells = Math.max(8, cells - TITLE_INDENT - (summary ? summaryCells + 2 : 0));

  const first = spread(
    [marker, seg(fit(status.label, STATUS_CELLS), { color: status.color, bold: true }), seg(truncate(jobTitle(job), titleCells), { bold: selected })],
    [seg(summary, { dim: true })],
    cells,
  );

  const info = detail(job, ctx);
  const rest = cells - INDENT;
  const showBar = job.status === 'running' || job.status === 'processing' || (job.status === 'paused' && job.progress.percent != null);
  if (!showBar) {
    const text = info.path ? truncateMiddle(info.text, rest) : truncate(info.text, rest);
    return [first, [' '.repeat(INDENT), seg(text, { color: info.color, dim: !info.color })]];
  }

  const barCells = cells >= 110 ? 30 : cells >= 90 ? 20 : 12;
  const bar = progressBar(job.progress.percent, barCells);
  const percent = fit(formatPercent(job.progress.percent) || '--', 4);
  const second: SegLike[] = [
    ' '.repeat(INDENT),
    seg(bar.full, { color: status.color }),
    seg(bar.empty, { dim: true }),
    ` ${percent} `,
    seg(truncate(info.text, Math.max(0, rest - barCells - 6)), { dim: job.status === 'paused' }),
  ];
  return [first, second];
}
