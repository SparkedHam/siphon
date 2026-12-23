import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { normalizeOptions } from '../../core/options';
import type { BinaryStatus, DownloadOptions, HistoryEntry, Job, Preset, Settings } from '../../core/types';
import type { InitialState, SiphonApi, ToolProgress } from '../../shared/ipc';
import { Icon } from './components/Icon';
import { IconButton } from './components/ui';

declare global {
  interface Window {
    siphon: SiphonApi;
  }
}

export const api: SiphonApi = window.siphon;

export type ViewName = 'downloads' | 'history' | 'presets' | 'settings';

/** The options the next download will use. Starts from the saved defaults. */
interface ComposerState {
  options: DownloadOptions;
  presetId: string;
}

interface AppState extends InitialState {
  toolProgress: ToolProgress | null;
  composer: ComposerState;
}

interface Toast {
  id: number;
  text: string;
  kind: 'info' | 'ok' | 'error';
  action?: { label: string; run: () => void };
}

interface Actions {
  setView(view: ViewName): void;
  /** Saving new defaults or a preset choice also resets the composer to them. */
  updateSettings(patch: Partial<Settings>): Promise<void>;
  setComposer(patch: Partial<ComposerState>): void;
  setPresets(presets: Preset[]): void;
  setHistory(history: HistoryEntry[]): void;
  setBinaries(binaries: BinaryStatus): void;
  clearToolProgress(): void;
  toast(text: string, kind?: Toast['kind'], action?: Toast['action']): void;
}

type AppContext = AppState & Actions & { view: ViewName };

const Ctx = createContext<AppContext | null>(null);

export function useApp(): AppContext {
  const value = useContext(Ctx);
  if (!value) throw new Error('useApp outside of AppProvider');
  return value;
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AppState | null>(null);
  const [view, setView] = useState<ViewName>('downloads');
  const [toasts, setToasts] = useState<Toast[]>([]);
  const nextToast = useRef(1);

  const patch = useCallback((fn: (s: AppState) => AppState) => setState((s) => (s ? fn(s) : s)), []);
  const dismiss = useCallback((id: number) => setToasts((list) => list.filter((t) => t.id !== id)), []);

  useEffect(() => {
    let alive = true;
    void api.getInitial().then((initial) => {
      if (!alive) return;
      const { defaults, lastPresetId } = initial.settings;
      setState({
        ...initial,
        toolProgress: null,
        composer: {
          options: normalizeOptions(defaults, defaults.outputDir),
          presetId: initial.presets.some((p) => p.id === lastPresetId) ? lastPresetId : '',
        },
      });
    });
    const offs = [
      api.on('job:update', (job: Job) =>
        patch((s) => {
          const index = s.jobs.findIndex((j) => j.id === job.id);
          const jobs = index === -1 ? [...s.jobs, job] : s.jobs.map((j, i) => (i === index ? job : j));
          return { ...s, jobs };
        }),
      ),
      api.on('job:removed', (id) => patch((s) => ({ ...s, jobs: s.jobs.filter((j) => j.id !== id) }))),
      api.on('history', (history) => patch((s) => ({ ...s, history }))),
      api.on('binaries', (binaries) => patch((s) => ({ ...s, binaries }))),
      api.on('tool:progress', (toolProgress) => patch((s) => ({ ...s, toolProgress }))),
    ];
    return () => {
      alive = false;
      offs.forEach((off) => off());
    };
  }, [patch]);

  // Stable identities, so screens can list these in effect dependencies without re-running.
  const actions = useMemo<Actions>(
    () => ({
      setView,
      toast(text, kind = 'info', action) {
        const id = nextToast.current++;
        setToasts((list) => [...list.slice(-3), { id, text, kind, action }]);
        setTimeout(() => dismiss(id), action ? 12000 : kind === 'error' ? 9000 : 4500);
      },
      async updateSettings(change) {
        // Apply at once so controls feel instant, then take the main process's word for it.
        patch((s) => ({
          ...s,
          settings: { ...s.settings, ...change },
          composer: {
            options: change.defaults ? normalizeOptions(change.defaults, change.defaults.outputDir) : s.composer.options,
            presetId: change.lastPresetId ?? s.composer.presetId,
          },
        }));
        const settings = await api.updateSettings(change);
        patch((s) => ({ ...s, settings }));
      },
      setComposer: (change) => patch((s) => ({ ...s, composer: { ...s.composer, ...change } })),
      setPresets: (presets) => patch((s) => ({ ...s, presets })),
      setHistory: (history) => patch((s) => ({ ...s, history })),
      setBinaries: (binaries) => patch((s) => ({ ...s, binaries })),
      clearToolProgress: () => patch((s) => ({ ...s, toolProgress: null })),
    }),
    [patch, dismiss],
  );

  const value = useMemo<AppContext | null>(() => (state ? { ...state, ...actions, view } : null), [state, actions, view]);

  if (!value) return null;
  return (
    <Ctx.Provider value={value}>
      {children}
      <div className="toasts" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`toast is-${t.kind}`}>
            <Icon className="toast-icon" name={t.kind === 'error' ? 'alert' : t.kind === 'ok' ? 'check' : 'info'} />
            <span className="toast-text">{t.text}</span>
            {t.action && (
              <button
                type="button"
                className="link"
                onClick={() => {
                  t.action?.run();
                  dismiss(t.id);
                }}
              >
                {t.action.label}
              </button>
            )}
            <IconButton icon="x" label="Dismiss" onClick={() => dismiss(t.id)} />
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
}
