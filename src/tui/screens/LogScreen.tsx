// What yt-dlp printed for one download.

import { useKeys } from '../hooks/useKeys';
import { useEffect, useState } from 'react';
import { Frame } from '../components/Frame';
import { Line, seg, spread } from '../components/Line';
import { useApp } from '../context';
import { useJobs } from '../hooks/useJobs';
import { clean, truncate, wrapLines } from '../text';
import { colors, STATUS } from '../theme';
import { jobTitle } from './jobRows';

export function LogScreen({ jobId }: { jobId: string }) {
  const app = useApp();
  const { manager } = app.engine;
  const job = useJobs(manager).find((j) => j.id === jobId);
  const { width: cells, height } = app.size;
  const page = Math.max(1, height - 2);
  const [follow, setFollow] = useState(true);
  const [top, setTop] = useState(0);
  const [, setTick] = useState(0);

  const live = job?.status === 'running' || job?.status === 'processing';
  // Log lines arrive without a job update, so poll while the download is going.
  useEffect(() => {
    if (!live) return;
    const timer = setInterval(() => setTick((t) => t + 1), 400);
    return () => clearInterval(timer);
  }, [live]);

  const log = manager.getLog(jobId);
  const rows = log.flatMap((line) => wrapLines(clean(line), cells));
  const maxTop = Math.max(0, rows.length - page);
  const offset = follow ? maxTop : Math.min(top, maxTop);

  const scrollTo = (next: number) => {
    const clamped = Math.max(0, Math.min(maxTop, next));
    setTop(clamped);
    setFollow(clamped >= maxTop);
  };

  useKeys((input, key) => {
    if (key.escape || input === 'q' || input === 'l') return app.pop();
    if (key.upArrow || input === 'k') return scrollTo(offset - 1);
    if (key.downArrow || input === 'j') return scrollTo(offset + 1);
    if (key.pageUp || (key.ctrl && input === 'b')) return scrollTo(offset - (page - 1));
    if (key.pageDown || input === ' ' || (key.ctrl && input === 'f')) return scrollTo(offset + (page - 1));
    if (key.home || input === 'g') return scrollTo(0);
    if (key.end || input === 'G' || input === 'f') return scrollTo(maxTop);
  });

  const status = job ? STATUS[job.status] : null;
  const position = rows.length > page ? `${offset + 1}-${Math.min(rows.length, offset + page)} of ${rows.length}${follow && live ? ', following' : ''}` : '';
  const title = job ? jobTitle(job) : 'This download was removed';

  return (
    <Frame
      title="Log"
      hints={[
        { keys: 'Up/Down', label: 'Scroll' },
        { keys: 'PgUp/PgDn', label: 'Page' },
        { keys: 'g/G', label: 'Top / bottom' },
        { keys: 'Esc', label: 'Back' },
      ]}
    >
      <Line
        segs={spread(
          [status ? seg(`${status.label}  `, { color: status.color, bold: true }) : null, seg(truncate(title, Math.max(10, cells - 14 - position.length)), { bold: true })],
          [seg(position, { dim: true })],
          cells,
        )}
      />
      <Line />
      {rows.length ? (
        rows.slice(offset, offset + page).map((row, i) => {
          const color = row.startsWith('ERROR') ? colors.bad : row.startsWith('WARNING') ? colors.warn : undefined;
          return <Line key={offset + i} segs={[seg(row, { color, dim: row.startsWith('$ ') })]} />;
        })
      ) : (
        <Line segs={[seg(job ? 'No output yet. The log fills in once yt-dlp starts this download.' : 'Press Esc to go back.', { dim: true })]} />
      )}
    </Frame>
  );
}
