import { useEffect, useMemo, useState } from 'react';
import { formatBytes, formatDuration, formatRelativeTime } from '../../../core/format';
import type { HistoryEntry } from '../../../core/types';
import { Icon } from '../components/Icon';
import { Button, Confirm, IconButton, Thumb } from '../components/ui';
import { shortPath } from '../lib/estimate';
import { api, useApp } from '../state';

const PAGE = 100;

function Row({ entry, missing }: { entry: HistoryEntry; missing: boolean }) {
  const { setHistory, toast } = useApp();
  const again = async () => {
    await api.addJobs([
      {
        url: entry.url,
        title: entry.title,
        thumbnail: entry.thumbnail,
        uploader: entry.uploader,
        duration: entry.duration,
        summary: entry.summary,
        presetName: entry.presetName,
        playlistTitle: entry.playlistTitle,
        // The old file is on disk under the same name, so it has to be replaced on purpose.
        options: { ...entry.options, overwrite: missing ? entry.options.overwrite : 'overwrite' },
      },
    ]);
    toast('Added to the queue', 'ok');
  };
  const open = async () => {
    if (!entry.filePath) return;
    const result = await api.openPath(entry.filePath);
    if (!result.ok) toast('Could not open the file. It may have been moved or deleted.', 'error');
  };
  return (
    <div className="item">
      <Thumb small src={entry.thumbnail} duration={formatDuration(entry.duration)} icon={entry.mode === 'audio' ? 'music' : 'film'} />
      <div className="item-body">
        <span className="item-title ellipsis" title={entry.title ?? entry.url}>
          {entry.title ?? entry.url}
        </span>
        <div className="meta">
          {entry.summary && <span>{entry.summary}</span>}
          {entry.bytes && <span>{formatBytes(entry.bytes)}</span>}
          {entry.uploader && <span>{entry.uploader}</span>}
          <span>{formatRelativeTime(entry.finishedAt)}</span>
        </div>
        {missing ? (
          <div className="status is-warn">
            <Icon name="alert" size={14} />
            <span>The file is no longer where it was saved</span>
          </div>
        ) : (
          entry.filePath && (
            <span className="faint ellipsis" title={entry.filePath}>
              {shortPath(entry.filePath)}
            </span>
          )
        )}
      </div>
      <div className="item-actions">
        {entry.filePath && !missing && (
          <>
            <IconButton icon="open" label="Open file" onClick={open} />
            <IconButton icon="folder" label="Show in folder" onClick={() => void api.showInFolder(entry.filePath!)} />
          </>
        )}
        <IconButton icon="retry" label="Download again" onClick={again} />
        <IconButton
          icon="link"
          label="Copy link"
          onClick={() => {
            void api.copyText(entry.url);
            toast('Link copied', 'ok');
          }}
        />
        <IconButton
          icon="x"
          label="Remove from history (keeps the file)"
          onClick={async () => setHistory(await api.removeHistory([entry.id]))}
        />
      </div>
    </div>
  );
}

export function History() {
  const { history, setHistory } = useApp();
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(PAGE);
  const [confirming, setConfirming] = useState(false);
  const [missing, setMissing] = useState<Set<string>>(new Set());

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return history;
    return history.filter((h) => [h.title, h.uploader, h.url, h.playlistTitle, h.summary].some((v) => v?.toLowerCase().includes(q)));
  }, [history, query]);
  const page = shown.slice(0, limit);

  // Flag entries whose file has been moved or deleted since.
  const pageKey = page.map((h) => h.id).join(',');
  useEffect(() => {
    let alive = true;
    const withFiles = page.filter((h) => h.filePath);
    void api.filesExist(withFiles.map((h) => h.filePath!)).then((exists) => {
      if (alive) setMissing(new Set(withFiles.filter((_, i) => !exists[i]).map((h) => h.id)));
    });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pageKey]);

  return (
    <div className="view-inner">
      <div className="view-head">
        <div className="grow">
          <h1 className="view-title">History</h1>
          <p className="view-sub">
            {history.length ? `${history.length} finished ${history.length === 1 ? 'download' : 'downloads'}` : 'Finished downloads are listed here.'}
          </p>
        </div>
        {history.length > 0 && (
          <Button variant="danger" icon="trash" onClick={() => setConfirming(true)}>
            Clear history
          </Button>
        )}
      </div>

      {history.length > 0 && (
        <input
          className="input"
          type="search"
          placeholder="Search by title, uploader or link"
          aria-label="Search history"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setLimit(PAGE);
          }}
        />
      )}

      {page.length > 0 ? (
        <div className="card list">
          {page.map((entry) => (
            <Row key={entry.id} entry={entry} missing={missing.has(entry.id)} />
          ))}
        </div>
      ) : (
        <div className="card empty">
          <Icon name="clock" size={24} className="faint" />
          <span className="empty-title">{history.length ? 'No matches' : 'Nothing here yet'}</span>
          <span>{history.length ? `Nothing in your history matches “${query}”.` : 'Once a download finishes you can reopen it or download it again from here.'}</span>
        </div>
      )}

      {shown.length > limit && (
        <div className="row" style={{ justifyContent: 'center' }}>
          <Button onClick={() => setLimit((n) => n + PAGE)}>Show {Math.min(PAGE, shown.length - limit)} more</Button>
        </div>
      )}

      {confirming && (
        <Confirm
          title="Clear all history?"
          body="This removes the list of finished downloads. The files themselves stay where they are."
          confirmLabel="Clear history"
          onConfirm={async () => setHistory(await api.clearHistory())}
          onClose={() => setConfirming(false)}
        />
      )}
    </div>
  );
}
