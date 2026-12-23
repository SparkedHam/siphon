// Home: the download queue.

import { useKeys } from '../hooks/useKeys';
import { useState } from 'react';
import { formatSpeed } from '../../core/format';
import type { Job } from '../../core/types';
import { Confirm, CONFIRM_HINTS } from '../components/Dialogs';
import { Frame, type Hint } from '../components/Frame';
import { Line, seg, spread } from '../components/Line';
import { useApp } from '../context';
import { useJobs } from '../hooks/useJobs';
import { useListNav } from '../hooks/useListNav';
import { handleTabKey, homeDir, TAB_HINTS } from '../keys';
import { clean, plural, tildify, wrapLines } from '../text';
import { colors, glyph } from '../theme';
import { jobRows, jobTitle } from './jobRows';

const isActive = (job: Job) => job.status === 'running' || job.status === 'processing';
const canPause = (job: Job) => isActive(job) || job.status === 'queued';
const canResume = (job: Job) => job.status === 'paused';
const canRetry = (job: Job) => job.status === 'error' || job.status === 'canceled';
const canCancel = (job: Job) => canPause(job) || job.status === 'paused';
const isFinished = (job: Job) => job.status === 'completed' || job.status === 'canceled';

interface Pending {
  title: string;
  detail: string;
  run(): void;
}

function EmptyQueue({ cells }: { cells: number }) {
  const { binaries } = useApp();
  const lines: { text: string; color?: string; bold?: boolean }[] = [
    { text: 'Nothing in the queue.', bold: true },
    { text: 'Press n, paste a link, and choose the quality and format you want.' },
    { text: 'You can also start with links: siphon <url> [more urls]' },
  ];
  if (binaries && !binaries.ytdlp.path) {
    lines.push({ text: '' }, { text: 'yt-dlp is not installed, so downloads cannot start. Press 4, then open Tools.', color: colors.warn });
  } else if (binaries && !binaries.ffmpeg.path) {
    lines.push({ text: '' }, { text: 'ffmpeg was not found. Without it, video and audio cannot be merged or converted.', color: colors.warn }, { text: 'Press 4, then open Tools to download it.', color: colors.warn });
  }
  return (
    <>
      <Line />
      {lines.flatMap((line, i) =>
        (line.text ? wrapLines(line.text, cells - 2) : ['']).map((text, j) => <Line key={`${i}-${j}`} segs={[' ', seg(text, { color: line.color, bold: line.bold })]} />),
      )}
    </>
  );
}

export function QueueScreen() {
  const app = useApp();
  const { manager } = app.engine;
  const jobs = useJobs(manager);
  const { width: cells, height } = app.size;
  const [pending, setPending] = useState<Pending | null>(null);

  const detailRows = height >= 15 && jobs.length ? 4 : 0;
  const page = Math.max(1, Math.floor((height - 1 - detailRows) / 2));
  const remembered = jobs.findIndex((j) => j.id === app.memory.get('queue.selected'));
  const nav = useListNav(jobs.length, page, Math.max(0, remembered));
  const job = jobs[nav.index] as Job | undefined;
  app.memory.set('queue.selected', job?.id);

  const remove = (target: Job) => {
    if (isActive(target)) {
      setPending({
        title: 'Remove this download?',
        detail: `"${jobTitle(target)}" is still downloading. Removing it stops the download and deletes the partial file.`,
        run: () => manager.remove(target.id),
      });
    } else {
      manager.remove(target.id);
    }
  };

  useKeys(
    (input, key) => {
      if (handleTabKey(app, input, key)) return;
      if (nav.handle(input, key)) return;
      if (input === 'P') {
        manager.pauseAll();
        return app.notify('Paused everything that was running or waiting.');
      }
      if (input === 'R') {
        manager.resumeAll();
        return app.notify('Resumed all paused downloads.');
      }
      if (input === 'C') {
        const count = jobs.filter(isFinished).length;
        manager.clearFinished();
        return app.notify(count ? `Cleared ${plural(count, 'finished download')} from the queue. Files and history are kept.` : 'Nothing finished to clear.');
      }
      if (!job) return;
      if (input === ' ' || input === 'p') {
        if (canPause(job)) manager.pause(job.id);
        else if (canResume(job) || canRetry(job)) manager.resume(job.id);
        return;
      }
      if (input === 'r') {
        if (canRetry(job) || canResume(job)) manager.resume(job.id);
        else app.notify(job.status === 'completed' ? 'This download already finished. Use History to download it again.' : 'This download is already going.');
        return;
      }
      if (input === 'c') {
        if (canCancel(job)) manager.cancel(job.id);
        return;
      }
      if (input === 'x' || key.delete || key.backspace) return remove(job);
      if (input === 'l' || key.return) return app.push({ name: 'log', jobId: job.id });
    },
    { isActive: !pending },
  );

  if (pending) {
    return (
      <Frame hints={CONFIRM_HINTS}>
        <Line />
        <Confirm
          title={pending.title}
          detail={pending.detail}
          width={cells}
          onYes={() => {
            pending.run();
            setPending(null);
          }}
          onNo={() => setPending(null)}
        />
      </Frame>
    );
  }

  const hints: Hint[] = [{ keys: 'n', label: 'New download' }];
  if (job) {
    if (canPause(job)) hints.push({ keys: 'p', label: 'Pause' });
    else if (canResume(job)) hints.push({ keys: 'p', label: 'Resume' });
    else if (canRetry(job)) hints.push({ keys: 'r', label: 'Retry' });
    if (canCancel(job)) hints.push({ keys: 'c', label: 'Cancel' });
    hints.push({ keys: 'x', label: 'Remove' }, { keys: 'l', label: 'Log' });
  }
  if (jobs.some(canPause)) hints.push({ keys: 'P', label: 'Pause all' });
  if (jobs.some(canResume)) hints.push({ keys: 'R', label: 'Resume all' });
  if (jobs.some(isFinished)) hints.push({ keys: 'C', label: 'Clear finished' });
  hints.push(...TAB_HINTS);

  if (!jobs.length) {
    return (
      <Frame hints={hints}>
        <EmptyQueue cells={cells} />
      </Frame>
    );
  }

  const speed = jobs.reduce((sum, j) => sum + (isActive(j) ? j.progress.speed ?? 0 : 0), 0);
  const range = jobs.length > page ? `${nav.offset + 1}-${Math.min(jobs.length, nav.offset + page)} of ${jobs.length}` : plural(jobs.length, 'download');
  const visible = jobs.slice(nav.offset, nav.offset + page);
  const context = { home: homeDir, canRun: !!app.binaries?.ytdlp.path };

  let detail: string[] = [];
  if (detailRows && job) {
    const where = job.status === 'error' ? `Error: ${clean(job.error)}` : job.filePath ? `File: ${tildify(job.filePath, homeDir)}` : `Folder: ${tildify(job.options.outputDir, homeDir)}`;
    const extra = job.currentItem ? `Now: ${clean(job.currentItem)}` : job.playlistTitle ? `Playlist: ${clean(job.playlistTitle)}` : '';
    detail = [...wrapLines(`Link: ${job.url}`, cells, 1), ...wrapLines(where, cells, extra ? 1 : 2), ...(extra ? wrapLines(extra, cells, 1) : [])];
  }

  return (
    <Frame hints={hints}>
      <Line segs={spread([seg(range, { dim: true })], [seg(speed > 0 ? `Total ${formatSpeed(speed)}` : '', { dim: true })], cells)} />
      {visible.flatMap((j) => {
        const [first, second] = jobRows(j, cells, j.id === job?.id, context);
        return [<Line key={`${j.id}-1`} segs={first} />, <Line key={`${j.id}-2`} segs={second} />];
      })}
      {detailRows ? (
        <>
          {Array.from({ length: Math.max(0, height - 1 - visible.length * 2 - detailRows) }, (_, i) => (
            <Line key={`pad-${i}`} />
          ))}
          <Line segs={[seg(glyph.rule.repeat(cells), { dim: true })]} />
          {[0, 1, 2].map((i) => (
            <Line key={`detail-${i}`} segs={[seg(detail[i] ?? '', { color: i > 0 && job?.status === 'error' && detail[i]?.length ? colors.bad : undefined })]} />
          ))}
        </>
      ) : null}
    </Frame>
  );
}
