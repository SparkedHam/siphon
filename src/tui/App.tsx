// Root of the terminal UI: starts the engine, owns navigation and the notice line, and
// shows exactly one screen at a time so only that screen listens to the keyboard.

import { Box, useInput, useWindowSize } from 'ink';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Engine } from '../core/engine';
import type { BinaryStatus } from '../core/types';
import { Line, seg } from './components/Line';
import { Spinner } from './components/Spinner';
import { InputGate } from './hooks/useKeys';
import { AppContext, FOOTER_ROWS, HEADER_ROWS, MIN_COLUMNS, MIN_ROWS, type AppContextValue, type Notice, type NoticeKind, type Route, type Tab } from './context';
import { DefaultsScreen } from './screens/DefaultsScreen';
import { FirstRunScreen } from './screens/FirstRunScreen';
import { HistoryScreen } from './screens/HistoryScreen';
import { LogScreen } from './screens/LogScreen';
import { NewDownloadScreen } from './screens/new/NewDownloadScreen';
import { PresetsScreen } from './screens/PresetsScreen';
import { QueueScreen } from './screens/QueueScreen';
import { QuitScreen } from './screens/QuitScreen';
import { SettingsScreen } from './screens/SettingsScreen';
import { ToolsScreen } from './screens/ToolsScreen';
import { colors } from './theme';

export interface AppProps {
  engine: Engine;
  /** Links given on the command line: the new-download screen opens with them filled in. */
  initialUrls?: string[];
  /** Stops downloads, saves and leaves. Supplied by the entry point, which owns the terminal. */
  onQuit(): void;
}

// The classic Windows console scrolls when the last cell is written, so leave one row free there.
const RESERVED_ROWS = process.platform === 'win32' ? 1 : 0;

function Message({ lines, columns, rows }: { lines: ReactNode; columns: number; rows: number }) {
  return (
    <Box flexDirection="column" width={columns} height={rows} paddingX={2} paddingY={1}>
      {lines}
    </Box>
  );
}

export function App({ engine, initialUrls = [], onQuit }: AppProps) {
  const win = useWindowSize();
  const columns = Math.max(20, win.columns || 80);
  const rows = Math.max(6, (win.rows || 24) - RESERVED_ROWS);

  const [phase, setPhase] = useState<'starting' | 'failed' | 'firstRun' | 'ready' | 'closing'>('starting');
  const [startError, setStartError] = useState('');
  const [binaries, setBinaries] = useState<BinaryStatus | null>(engine.binaries);
  const [tab, setTab] = useState<Tab>('queue');
  const [stack, setStack] = useState<Route[]>([]);
  const [notice, setNotice] = useState<Notice | null>(null);
  const memory = useRef(new Map<string, unknown>()).current;
  const noticeTimer = useRef<NodeJS.Timeout | null>(null);

  useEffect(() => {
    engine.on('binaries', setBinaries);
    engine.init().then(
      () => {
        setBinaries(engine.binaries);
        if (initialUrls.length) setStack([{ name: 'new', urls: initialUrls }]);
        setPhase(engine.binaries?.ytdlp.path ? 'ready' : 'firstRun');
      },
      (error: Error) => {
        setStartError(error.message);
        setPhase('failed');
      },
    );
    return () => {
      engine.off('binaries', setBinaries);
      if (noticeTimer.current) clearTimeout(noticeTimer.current);
    };
    // The engine and the command-line links never change while the app runs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const notify = useCallback((text: string, kind: NoticeKind = 'info') => {
    if (noticeTimer.current) clearTimeout(noticeTimer.current);
    setNotice({ text, kind });
    noticeTimer.current = setTimeout(() => setNotice(null), kind === 'error' || kind === 'warn' ? 10000 : 5000);
    noticeTimer.current.unref();
  }, []);

  const quitNow = useCallback(() => {
    setPhase('closing');
    onQuit();
  }, [onQuit]);

  const push = useCallback((route: Route) => setStack((s) => [...s, route]), []);
  const pop = useCallback(() => setStack((s) => s.slice(0, -1)), []);

  const requestQuit = useCallback(() => {
    const busy = engine.manager.list().some((j) => j.status === 'running' || j.status === 'processing');
    if (busy) push({ name: 'quit' });
    else quitNow();
  }, [engine, push, quitNow]);

  // Ctrl+C always quits, whatever screen or text field has the keyboard.
  useInput((input, key) => {
    if (key.ctrl && input === 'c') quitNow();
    else if (phase === 'failed' && (input === 'q' || key.escape)) quitNow();
  });

  const context = useMemo<AppContextValue>(
    () => ({
      engine,
      binaries,
      size: { columns, rows, width: columns - 2, height: rows - HEADER_ROWS - FOOTER_ROWS },
      tab,
      setTab: (next) => {
        setStack([]);
        setTab(next);
      },
      push,
      pop,
      notice,
      notify,
      requestQuit,
      quitNow,
      memory,
    }),
    [engine, binaries, columns, rows, tab, push, pop, notice, notify, requestQuit, quitNow, memory],
  );

  if (phase === 'closing') {
    return <Message columns={columns} rows={rows} lines={<Line segs={['Stopping downloads and saving the queue...']} />} />;
  }
  if (phase === 'starting') {
    return (
      <Message
        columns={columns}
        rows={rows}
        lines={
          <>
            <Line segs={[seg('Siphon', { bold: true, color: colors.accent })]} />
            <Line />
            <Spinner label="Looking for yt-dlp and ffmpeg..." />
          </>
        }
      />
    );
  }
  if (phase === 'failed') {
    return (
      <Message
        columns={columns}
        rows={rows}
        lines={
          <>
            <Line segs={[seg('Siphon could not start', { bold: true, color: colors.bad })]} />
            <Line />
            <Line segs={[startError]} />
            <Line segs={[`Check that this folder can be written to: ${engine.dir}`]} />
            <Line />
            <Line segs={[seg('q', { bold: true }), ' Quit']} />
          </>
        }
      />
    );
  }

  const top = stack[stack.length - 1];
  let screen: ReactNode;
  if (phase === 'firstRun') screen = <FirstRunScreen onDone={() => setPhase('ready')} />;
  else if (top?.name === 'new') screen = <NewDownloadScreen key={stack.length} urls={top.urls} options={top.options} presetName={top.presetName} />;
  else if (top?.name === 'log') screen = <LogScreen jobId={top.jobId} />;
  else if (top?.name === 'tools') screen = <ToolsScreen />;
  else if (top?.name === 'defaults') screen = <DefaultsScreen />;
  else if (top?.name === 'quit') screen = <QuitScreen />;
  else if (tab === 'history') screen = <HistoryScreen />;
  else if (tab === 'presets') screen = <PresetsScreen />;
  else if (tab === 'settings') screen = <SettingsScreen />;
  else screen = <QueueScreen />;

  // A window that is too small hides the screen but keeps it alive, so nothing typed or
  // picked so far is lost while the window is being resized.
  const tooSmall = columns < MIN_COLUMNS || rows < MIN_ROWS - RESERVED_ROWS;

  return (
    <AppContext.Provider value={context}>
      <InputGate.Provider value={!tooSmall}>
        <Box flexDirection="column" width={columns} height={rows} display={tooSmall ? 'none' : 'flex'}>
          {screen}
        </Box>
        {tooSmall ? (
          <Message
            columns={columns}
            rows={rows}
            lines={
              <>
                <Line segs={[seg('Siphon', { bold: true, color: colors.accent })]} />
                <Line segs={[`This window is ${win.columns} x ${win.rows}.`]} />
                <Line segs={[`Make it at least ${MIN_COLUMNS} x ${MIN_ROWS}.`]} />
                <Line segs={[seg('Ctrl+C quits.', { dim: true })]} />
              </>
            }
          />
        ) : null}
      </InputGate.Provider>
    </AppContext.Provider>
  );
}
