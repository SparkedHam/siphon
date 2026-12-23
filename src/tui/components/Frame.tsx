// The chrome around every screen: a header with the tabs or a title, the body, and a footer
// that shows the latest notice and the keys that work right now.

import { Box } from 'ink';
import type { ReactNode } from 'react';
import { TABS, useApp, type NoticeKind } from '../context';
import { useJobs } from '../hooks/useJobs';
import { colors, glyph } from '../theme';
import { fit, truncate, width } from '../text';
import { Line, seg, segsWidth, spread, type SegLike } from './Line';

export interface Hint {
  keys: string;
  label: string;
}

/** Packs key hints into at most `maxLines` rows. Hints that do not fit are left off the end. */
export function packHints(hints: Hint[], cells: number, maxLines = 2): Hint[][] {
  const lines: Hint[][] = [[]];
  let used = 0;
  for (const hint of hints) {
    const w = width(hint.keys) + 1 + width(hint.label);
    const gap = lines[lines.length - 1].length ? 3 : 0;
    if (used + gap + w > cells) {
      if (lines.length === maxLines) break;
      lines.push([]);
      used = 0;
    }
    used += (lines[lines.length - 1].length ? 3 : 0) + w;
    lines[lines.length - 1].push(hint);
  }
  return lines;
}

function HintLine({ hints }: { hints: Hint[] }) {
  const segs: SegLike[] = [];
  hints.forEach((hint, i) => {
    if (i) segs.push('   ');
    segs.push(seg(hint.keys, { bold: true, color: colors.accent }), ` ${hint.label}`);
  });
  return <Line segs={segs} />;
}

const NOTICE_STYLE: Record<NoticeKind, { prefix: string; color: string | undefined }> = {
  info: { prefix: '', color: undefined },
  ok: { prefix: '', color: colors.ok },
  warn: { prefix: 'Note: ', color: colors.warn },
  error: { prefix: 'Error: ', color: colors.bad },
};

function queueSummary(counts: { running: number; waiting: number; paused: number; failed: number }): string {
  const parts: string[] = [];
  if (counts.running) parts.push(`${counts.running} running`);
  if (counts.waiting) parts.push(`${counts.waiting} waiting`);
  if (counts.paused) parts.push(`${counts.paused} paused`);
  if (counts.failed) parts.push(`${counts.failed} failed`);
  return parts.join(` ${glyph.dot} `);
}

export interface FrameProps {
  /** Breadcrumb for screens that sit on top of a tab. Leave out to show the tab bar. */
  title?: string;
  hints: Hint[];
  children?: ReactNode;
}

export function Frame({ title, hints, children }: FrameProps) {
  const { size, tab, notice, engine } = useApp();
  const jobs = useJobs(engine.manager);
  const cells = size.width;

  const counts = { running: 0, waiting: 0, paused: 0, failed: 0 };
  for (const job of jobs) {
    if (job.status === 'running' || job.status === 'processing') counts.running++;
    else if (job.status === 'queued') counts.waiting++;
    else if (job.status === 'paused') counts.paused++;
    else if (job.status === 'error') counts.failed++;
  }

  const left: SegLike[] = [seg('Siphon', { bold: true, color: colors.accent }), '  '];
  if (title) {
    left.push(seg(title, { bold: true }));
  } else {
    TABS.forEach((t, i) => {
      const label = `${i + 1} ${t.label}`;
      left.push(t.id === tab ? seg(`[${label}]`, { bold: true }) : seg(` ${label} `, { dim: true }), ' ');
    });
  }
  const room = cells - segsWidth(left) - 2;
  const summary = room >= 12 ? truncate(queueSummary(counts), room) : '';
  const header = spread(left, [seg(summary, { dim: true })], cells);

  const hintLines = packHints(hints, cells);
  const style = notice ? NOTICE_STYLE[notice.kind] : null;

  return (
    <Box flexDirection="column" width={size.columns} paddingX={1}>
      <Line segs={header} />
      <Line segs={[seg(glyph.rule.repeat(cells), { dim: true })]} />
      <Box flexDirection="column" height={size.height} width={cells} overflow="hidden">
        {children}
      </Box>
      {notice && style ? (
        <Line segs={[seg(fit(style.prefix + notice.text, cells), { color: style.color, bold: notice.kind === 'error' })]} />
      ) : (
        <Line segs={[seg(glyph.rule.repeat(cells), { dim: true })]} />
      )}
      <HintLine hints={hintLines[0] ?? []} />
      <HintLine hints={hintLines[1] ?? []} />
    </Box>
  );
}
