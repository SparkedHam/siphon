import { useCallback, useEffect, useState } from 'react';
import { extractUrls } from '../../core/format';
import { Icon, type IconName } from './components/Icon';
import { api, useApp, type ViewName } from './state';
import { Downloads } from './views/Downloads';
import { History } from './views/History';
import { Presets } from './views/Presets';
import { Settings } from './views/Settings';

const NAV: { id: ViewName; label: string; icon: IconName }[] = [
  { id: 'downloads', label: 'Downloads', icon: 'download' },
  { id: 'history', label: 'History', icon: 'clock' },
  { id: 'presets', label: 'Presets', icon: 'sliders' },
  { id: 'settings', label: 'Settings', icon: 'gear' },
];

export function App() {
  const { view, setView, jobs, binaries, platform, toast } = useApp();
  const [incoming, setIncoming] = useState<string[] | null>(null);
  const handled = useCallback(() => setIncoming(null), []);

  const activeCount = jobs.filter((j) => j.status === 'running' || j.status === 'processing' || j.status === 'queued').length;

  useEffect(() => {
    const offs = [
      api.on('open:urls', (urls) => setIncoming(urls)),
      api.on('clipboard:url', (url) => toast(`Copied link: ${url}`, 'info', { label: 'Add', run: () => setIncoming([url]) })),
    ];
    // Links dragged from a browser onto the window.
    const onDragOver = (e: DragEvent) => e.preventDefault();
    const onDrop = (e: DragEvent) => {
      e.preventDefault();
      const text = e.dataTransfer?.getData('text/uri-list') || e.dataTransfer?.getData('text/plain') || '';
      const urls = extractUrls(text);
      if (urls.length) setIncoming(urls);
    };
    window.addEventListener('dragover', onDragOver);
    window.addEventListener('drop', onDrop);
    return () => {
      offs.forEach((off) => off());
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('drop', onDrop);
    };
  }, [toast]);

  const toolsOk = !!binaries?.ytdlp.path && !!binaries?.ffmpeg.path;
  const toolsText = !binaries?.ytdlp.path ? 'yt-dlp missing' : !binaries.ffmpeg.path ? 'ffmpeg missing' : `yt-dlp ${binaries.ytdlp.version ?? ''}`;

  return (
    <div className={`app ${platform === 'darwin' ? 'is-mac' : ''}`}>
      {platform === 'darwin' && <div className="drag-strip" style={{ pointerEvents: 'auto' }} />}
      <aside className="sidebar">
        <div className="brand">
          <span className="brand-mark">
            <Icon name="drop" size={14} />
          </span>
          <span>Siphon</span>
        </div>
        <nav className="nav" aria-label="Sections">
          {NAV.map((item) => (
            <button key={item.id} type="button" className="nav-item" aria-current={view === item.id ? 'page' : undefined} onClick={() => setView(item.id)} title={item.label}>
              <Icon name={item.icon} />
              <span>{item.label}</span>
              {item.id === 'downloads' && activeCount > 0 && <span className="badge">{activeCount}</span>}
            </button>
          ))}
        </nav>
        <div className="sidebar-foot">
          <button type="button" className="tool-chip" onClick={() => setView('settings')} title="Tools status. Click for details.">
            <span className={`dot ${toolsOk ? '' : binaries?.ytdlp.path ? 'is-warn' : 'is-bad'}`} />
            <span className="ellipsis">{toolsText}</span>
          </button>
        </div>
      </aside>
      <main className="main">
        {/* Downloads stays mounted so a half-configured download survives a trip to Settings. */}
        <div className="view" hidden={view !== 'downloads'}>
          <Downloads incoming={incoming} onIncomingHandled={handled} />
        </div>
        {view === 'history' && (
          <div className="view">
            <History />
          </div>
        )}
        {view === 'presets' && (
          <div className="view">
            <Presets />
          </div>
        )}
        {view === 'settings' && (
          <div className="view">
            <Settings />
          </div>
        )}
      </main>
    </div>
  );
}
