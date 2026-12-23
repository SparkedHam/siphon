import { useEffect, useRef, useState } from 'react';
import { formatBytes, formatDuration, formatEta, formatPercent, formatSpeed } from '../../../core/format';
import { MAX_ATTEMPTS } from '../../../core/progress';
import type { Job } from '../../../core/types';
import { Icon } from '../components/Icon';
import { Button, IconButton, Modal, Thumb } from '../components/ui';
import { fileName } from '../lib/estimate';
import { api, useApp } from '../state';

function LogModal({ job, onClose }: { job: Job; onClose: () => void }) {
  const { toast } = useApp();
  const [lines, setLines] = useState<string[]>([]);
  const end = useRef<HTMLDivElement>(null);
  const live = job.status === 'running' || job.status === 'processing';

  useEffect(() => {
    let alive = true;
    const load = () => void api.getLog(job.id).then((log) => alive && setLines(log));
    load();
    const timer = live ? setInterval(load, 1000) : null;
    return () => {
      alive = false;
      if (timer) clearInterval(timer);
    };
  }, [job.id, live]);

  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end' });
  }, [lines.length]);

  return (
    <Modal
      title={`Log: ${job.title ?? job.url}`}
      onClose={onClose}
      footer={
        <Button
          icon="copy"
          onClick={() => {
            void api.copyText(lines.join('\n'));
            toast('Log copied', 'ok');
          }}
        >
          Copy log
        </Button>
      }
    >
      {lines.length ? <pre className="log">{lines.join('\n')}</pre> : <p className="muted">Nothing logged yet. The log fills in once the download starts.</p>}
      <div ref={end} />
    </Modal>
  );
}

function statusLine(job: Job): { text: string; tone?: 'error' | 'ok' | 'warn' } {
  const p = job.progress;
  switch (job.status) {
    case 'queued':
      if (job.attempt && job.attempt > 1) return { text: `That did not go through. Trying again (attempt ${job.attempt} of ${MAX_ATTEMPTS})…`, tone: 'warn' };
      return { text: 'Waiting for a free slot' };
    case 'paused':
      return { text: p.percent ? `Paused at ${formatPercent(p.percent)}` : 'Paused' };
    case 'canceled':
      return { text: 'Canceled' };
    case 'error':
      return { text: job.error ?? 'Failed', tone: 'error' };
    case 'completed':
      if (!job.files.length) return { text: job.note ?? 'Nothing new to download', tone: 'warn' };
      if (job.note) return { text: `Saved, with a problem: ${job.note}`, tone: 'warn' };
      return { text: job.files.length > 1 ? `Saved ${job.files.length} files` : `Saved as ${fileName(job.filePath ?? '')}`, tone: 'ok' };
    case 'processing':
      return { text: `${job.phase ?? 'Processing'}…` };
    case 'running': {
      if (job.phase !== 'Downloading') return { text: `${job.phase ?? 'Starting'}…` };
      const parts = [
        p.percent != null ? formatPercent(p.percent) : '',
        p.totalBytes ? `${formatBytes(p.downloadedBytes)} of ${formatBytes(p.totalBytes)}` : formatBytes(p.downloadedBytes),
        formatSpeed(p.speed),
        p.eta != null ? `${formatEta(p.eta)} left` : '',
        p.streamCount > 1 ? `part ${p.stream} of ${p.streamCount}` : '',
      ];
      return { text: parts.filter(Boolean).join(' · ') };
    }
  }
}

function JobRow({ job }: { job: Job }) {
  const { toast } = useApp();
  const [showLog, setShowLog] = useState(false);
  const act = (action: 'pause' | 'resume' | 'cancel' | 'remove') => void api.jobAction(action, job.id);
  const active = job.status === 'running' || job.status === 'processing';
  const status = statusLine(job);
  const showBar = active || job.status === 'paused' || job.status === 'queued';
  const indeterminate = active && (job.progress.percent == null || job.status === 'processing' || job.phase !== 'Downloading');

  const open = async () => {
    if (!job.filePath) return;
    const result = await api.openPath(job.filePath);
    if (!result.ok) toast(`Could not open the file. It may have been moved or deleted.`, 'error');
  };

  return (
    <div className="item">
      <Thumb small src={job.thumbnail} duration={formatDuration(job.duration)} icon={job.options.mode === 'audio' ? 'music' : 'film'} />
      <div className="item-body">
        <span className="item-title ellipsis" title={job.title ?? job.url}>
          {job.title ?? job.url}
        </span>
        <div className="meta">
          {job.summary && <span>{job.summary}</span>}
          {job.uploader && <span>{job.uploader}</span>}
          {job.playlistTitle && <span>{job.playlistTitle}</span>}
          {job.itemCount && job.itemCount > 1 && (
            <span>
              item {job.itemIndex} of {job.itemCount}
              {job.currentItem ? `: ${job.currentItem}` : ''}
            </span>
          )}
        </div>
        {showBar && (
          <div
            className={`progress ${job.status === 'paused' || job.status === 'queued' ? 'is-paused' : ''} ${indeterminate ? 'is-indeterminate' : ''}`}
            role="progressbar"
            aria-label={`Progress for ${job.title ?? job.url}`}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={indeterminate ? undefined : Math.round((job.progress.percent ?? 0) * 100)}
          >
            <div className="progress-fill" style={{ width: `${(job.progress.percent ?? 0) * 100}%` }} />
          </div>
        )}
        <div className={`status tnum ${status.tone ? `is-${status.tone}` : ''}`}>
          {status.tone === 'error' && <Icon name="alert" size={14} />}
          {status.tone === 'ok' && <Icon name="check" size={14} />}
          <span className={status.tone === 'error' ? 'selectable' : 'ellipsis'}>{status.text}</span>
        </div>
      </div>
      <div className="item-actions">
        {(active || job.status === 'queued') && <IconButton icon="pause" label="Pause" onClick={() => act('pause')} />}
        {job.status === 'paused' && <IconButton icon="play" label="Resume" onClick={() => act('resume')} />}
        {(job.status === 'error' || job.status === 'canceled') && <IconButton icon="retry" label="Try again" onClick={() => act('resume')} />}
        {job.status === 'completed' && job.filePath && (
          <>
            <IconButton icon="open" label="Open file" onClick={open} />
            <IconButton icon="folder" label="Show in folder" onClick={() => void api.showInFolder(job.filePath!)} />
          </>
        )}
        {job.status !== 'queued' && <IconButton icon="terminal" label="View log" onClick={() => setShowLog(true)} />}
        {active || job.status === 'queued' || job.status === 'paused' ? (
          <IconButton icon="x" danger label="Cancel and delete the partial file" onClick={() => act('cancel')} />
        ) : (
          <IconButton icon="x" label="Remove from this list" onClick={() => act('remove')} />
        )}
      </div>
      {showLog && <LogModal job={job} onClose={() => setShowLog(false)} />}
    </div>
  );
}

export function Queue() {
  const { jobs } = useApp();
  const active = jobs.filter((j) => j.status === 'running' || j.status === 'processing' || j.status === 'queued');
  const paused = jobs.filter((j) => j.status === 'paused');
  const finished = jobs.filter((j) => j.status === 'completed' || j.status === 'canceled');
  const speed = jobs.reduce((sum, j) => sum + (j.status === 'running' ? (j.progress.speed ?? 0) : 0), 0);
  // Newest first, but keep whatever is in flight at the top.
  const rank = (j: Job) => (j.status === 'running' || j.status === 'processing' ? 0 : j.status === 'queued' ? 1 : j.status === 'paused' ? 2 : 3);
  const ordered = [...jobs].sort((a, b) => rank(a) - rank(b) || (rank(a) === 3 ? (b.finishedAt ?? 0) - (a.finishedAt ?? 0) : a.addedAt - b.addedAt));

  return (
    <section aria-label="Queue" className="stack" style={{ gap: 10 }}>
      <div className="list-head">
        <h2 className="section-title">Queue</h2>
        {jobs.length > 0 && (
          <span className="faint tnum">
            {active.length ? `${active.length} active` : 'idle'}
            {speed > 0 ? ` · ${formatSpeed(speed)}` : ''}
          </span>
        )}
        <span className="grow" />
        {active.length > 0 && (
          <Button size="small" variant="ghost" icon="pause" onClick={() => void api.queueAction('pauseAll')}>
            Pause all
          </Button>
        )}
        {paused.length > 0 && (
          <Button size="small" variant="ghost" icon="play" onClick={() => void api.queueAction('resumeAll')}>
            Resume all
          </Button>
        )}
        {finished.length > 0 && (
          <Button size="small" variant="ghost" onClick={() => void api.queueAction('clearFinished')}>
            Clear finished
          </Button>
        )}
      </div>
      {jobs.length ? (
        <div className="card list">
          {ordered.map((job) => (
            <JobRow key={job.id} job={job} />
          ))}
        </div>
      ) : (
        <div className="card empty">
          <Icon name="download" size={24} className="faint" />
          <span className="empty-title">No downloads yet</span>
          <span>Paste a link above. Videos, playlists and whole channels all work.</span>
        </div>
      )}
    </section>
  );
}
