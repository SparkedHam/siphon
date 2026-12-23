import { useState, type ReactNode } from 'react';
import { formatBytes } from '../../../core/format';
import type { BinaryInfo, JsRuntimeChoice, Theme } from '../../../core/types';
import type { Tool } from '../../../shared/ipc';
import { Icon } from '../components/Icon';
import { Button, Notice } from '../components/ui';
import { shortPath } from '../lib/estimate';
import { api, useApp } from '../state';
import { OptionsForm } from './OptionsForm';

function Setting({ title, hint, children }: { title: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <div className="setting">
      <div className="setting-text">
        <div className="setting-title">{title}</div>
        {hint && <div className="muted">{hint}</div>}
      </div>
      <div className="setting-control">{children}</div>
    </div>
  );
}

function Switch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <label className="check" style={{ padding: 0 }}>
      <input type="checkbox" role="switch" aria-label={label} checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span className="switch" aria-hidden="true" />
    </label>
  );
}

const SOURCE_LABEL = { system: 'installed on this computer', managed: 'downloaded by Siphon', custom: 'chosen by you' } as const;

function ToolRow({
  name,
  purpose,
  info,
  busy,
  children,
}: {
  name: string;
  purpose: string;
  info: BinaryInfo | undefined;
  busy: ReactNode;
  children: ReactNode;
}) {
  const found = !!info?.path;
  return (
    <div className="setting" style={{ alignItems: 'flex-start' }}>
      <span className={`dot ${found ? '' : 'is-bad'}`} style={{ marginTop: 6 }} />
      <div className="setting-text">
        <div className="setting-title">
          {name} <span className="muted" style={{ fontWeight: 400 }}>{found ? (info?.version ?? '') : 'not found'}</span>
        </div>
        <div className="muted">{purpose}</div>
        {found && (
          <div className="faint ellipsis selectable" title={info!.path!}>
            {shortPath(info!.path!)} · {SOURCE_LABEL[info!.source ?? 'system']}
          </div>
        )}
        {busy}
      </div>
      <div className="setting-control">{children}</div>
    </div>
  );
}

const RUNTIME_CHOICES: { value: JsRuntimeChoice; label: string }[] = [
  { value: 'auto', label: 'Automatic' },
  { value: 'deno', label: 'Deno' },
  { value: 'node', label: 'Node.js' },
  { value: 'bun', label: 'Bun' },
  { value: 'quickjs', label: 'QuickJS' },
  { value: 'builtin', label: 'Built in' },
  { value: 'none', label: 'None' },
];
const RUNTIME_NAME: Record<string, string> = { deno: 'Deno', node: 'Node.js', bun: 'Bun', quickjs: 'QuickJS' };
const RUNTIME_SOURCE = { system: 'installed on this computer', builtin: 'built into Siphon', custom: 'chosen by you' } as const;

/** Lets the user pick which JavaScript runtime yt-dlp uses, and shows what that resolved to. */
function RuntimeRow({ disabled }: { disabled: boolean }) {
  const { settings, binaries, updateSettings, setBinaries, toast } = useApp();
  const runtime = binaries?.jsRuntime;
  const choice = settings.jsRuntime;
  const active = !!runtime && runtime.kind !== 'none';
  const canLocate = choice !== 'auto' && choice !== 'builtin' && choice !== 'none';

  // The main process re-resolves the runtime on these changes and pushes the result to the page.
  const apply = (patch: { jsRuntime?: JsRuntimeChoice; jsRuntimePath?: string }) => updateSettings(patch);
  const locate = async () => {
    const file = await api.chooseFile(`Choose the ${RUNTIME_NAME[choice] ?? 'runtime'} program`);
    if (file) await apply({ jsRuntimePath: file });
  };

  const label = (c: (typeof RUNTIME_CHOICES)[number]) => {
    if (c.value === 'auto' || c.value === 'none') return c.label;
    const found = !!runtime?.available[c.value] || (c.value === choice && runtime?.source === 'custom');
    return found ? c.label : `${c.label} (not found)`;
  };

  return (
    <div className="setting" style={{ alignItems: 'flex-start' }}>
      <span className={`dot ${active ? (runtime?.fellBack ? 'is-warn' : '') : 'is-warn'}`} style={{ marginTop: 6 }} />
      <div className="setting-text">
        <div className="setting-title">
          JavaScript runtime{' '}
          <span className="muted" style={{ fontWeight: 400 }}>
            {active ? `${RUNTIME_NAME[runtime!.kind]} ${runtime!.version ?? ''}` : choice === 'none' ? 'turned off' : 'not found'}
          </span>
        </div>
        <div className="muted">YouTube needs one to unlock every format. Automatic uses Deno or Node if installed, otherwise the one built into Siphon.</div>
        {active && runtime?.path && (
          <div className="faint ellipsis selectable" title={runtime.path}>
            {shortPath(runtime.path)} · {RUNTIME_SOURCE[runtime.source ?? 'system']}
          </div>
        )}
        {runtime?.fellBack && (
          <div className="status is-warn" role="status">
            <Icon name="alert" size={14} />
            <span>
              {RUNTIME_NAME[choice] ?? 'That runtime'} was not found on this computer
              {active ? `, so ${RUNTIME_NAME[runtime.kind]} is used instead.` : '.'} Install it, or point to it with Locate.
            </span>
          </div>
        )}
        {!active && !runtime?.fellBack && (
          <div className="status is-warn" role="status">
            <Icon name="alert" size={14} />
            <span>Without a runtime, YouTube downloads still work but some formats will be missing.</span>
          </div>
        )}
      </div>
      <div className="setting-control">
        <select
          className="select"
          style={{ width: 190 }}
          aria-label="JavaScript runtime"
          value={choice}
          disabled={disabled}
          onChange={(e) => void apply({ jsRuntime: e.target.value as JsRuntimeChoice, jsRuntimePath: '' })}
        >
          {RUNTIME_CHOICES.map((c) => (
            <option key={c.value} value={c.value}>
              {label(c)}
            </option>
          ))}
        </select>
        {canLocate &&
          (settings.jsRuntimePath ? (
            <Button variant="ghost" disabled={disabled} onClick={() => void apply({ jsRuntimePath: '' })}>
              Use automatic
            </Button>
          ) : (
            <Button variant="ghost" disabled={disabled} onClick={() => void locate()}>
              Locate…
            </Button>
          ))}
        <Button
          variant="ghost"
          icon="retry"
          disabled={disabled}
          onClick={async () => {
            setBinaries(await api.refreshBinaries());
            toast('Checked again', 'ok');
          }}
        >
          Check again
        </Button>
      </div>
    </div>
  );
}

export function Settings() {
  const app = useApp();
  const { settings, binaries, toolProgress, updateSettings, setBinaries, clearToolProgress } = app;
  const [working, setWorking] = useState<Tool | 'update' | null>(null);
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);

  const run = async (what: Tool | 'update') => {
    setWorking(what);
    setResult(null);
    const outcome = what === 'update' ? await api.updateYtDlp() : await api.installTool(what);
    setBinaries(outcome.binaries);
    clearToolProgress();
    setWorking(null);
    setResult({ ok: outcome.ok, message: outcome.message });
  };

  const progressText = (tool: Tool) => {
    if (working !== tool && !(working === 'update' && tool === 'ytdlp')) return null;
    const p = toolProgress && toolProgress.tool === tool ? toolProgress : null;
    return (
      <div className="status" role="status">
        <Icon name="spinner" size={14} />
        {p ? `Downloading ${formatBytes(p.received)}${p.total ? ` of ${formatBytes(p.total)}` : ''}` : 'Working…'}
      </div>
    );
  };

  const choosePath = async (key: 'ytdlpPath' | 'ffmpegPath', title: string) => {
    const file = await api.chooseFile(title);
    if (!file) return;
    await updateSettings({ [key]: file });
  };
  const clearPath = async (key: 'ytdlpPath' | 'ffmpegPath') => {
    await updateSettings({ [key]: '' });
  };

  const chooseFolder = async () => {
    const dir = await api.chooseFolder(settings.defaults.outputDir);
    if (dir) await updateSettings({ defaults: { ...settings.defaults, outputDir: dir } });
  };

  return (
    <div className="view-inner">
      <div className="view-head">
        <div className="grow">
          <h1 className="view-title">Settings</h1>
          <p className="view-sub">Changes are saved as you make them.</p>
        </div>
      </div>

      <section className="stack" style={{ gap: 10 }}>
        <h2 className="section-title">General</h2>
        <div className="card">
          <Setting title="Download folder" hint={<span className="selectable">{settings.defaults.outputDir}</span>}>
            <Button icon="folder" onClick={chooseFolder}>
              Change
            </Button>
          </Setting>
          <Setting title="Downloads at the same time" hint="More is faster overall, but some sites slow you down or block you.">
            <select
              className="select"
              style={{ width: 76 }}
              aria-label="Downloads at the same time"
              value={settings.maxConcurrent}
              onChange={(e) => void updateSettings({ maxConcurrent: Number(e.target.value) })}
            >
              {[1, 2, 3, 4, 5, 6, 8].map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </Setting>
          <Setting title="Appearance">
            <select className="select" style={{ width: 150 }} aria-label="Appearance" value={settings.theme} onChange={(e) => void updateSettings({ theme: e.target.value as Theme })}>
              <option value="system">Match the system</option>
              <option value="dark">Dark</option>
              <option value="light">Light</option>
            </select>
          </Setting>
          <Setting title="Offer links I copy" hint="When you copy a link while Siphon is open, it offers to add it.">
            <Switch label="Offer links I copy" checked={settings.clipboardWatch} onChange={(clipboardWatch) => void updateSettings({ clipboardWatch })} />
          </Setting>
          <Setting title="Notify me when a download finishes" hint="Only when the window is in the background.">
            <Switch label="Notify me when a download finishes" checked={settings.notifyOnComplete} onChange={(notifyOnComplete) => void updateSettings({ notifyOnComplete })} />
          </Setting>
        </div>
      </section>

      <section className="stack" style={{ gap: 10 }} id="tools">
        <h2 className="section-title">Tools</h2>
        {result && (
          <Notice kind={result.ok ? 'accent' : 'error'} title={result.ok ? 'Done' : 'That did not work'}>
            {result.message}
          </Notice>
        )}
        <div className="card">
          <ToolRow name="yt-dlp" purpose="Looks up links and downloads them." info={binaries?.ytdlp} busy={progressText('ytdlp')}>
            {binaries?.ytdlp.path ? (
              <Button disabled={!!working} onClick={() => void run('update')}>
                Check for update
              </Button>
            ) : (
              <Button variant="primary" icon="download" disabled={!!working} onClick={() => void run('ytdlp')}>
                Download yt-dlp
              </Button>
            )}
            {settings.ytdlpPath ? (
              <Button variant="ghost" disabled={!!working} onClick={() => void clearPath('ytdlpPath')}>
                Use automatic
              </Button>
            ) : (
              <Button variant="ghost" disabled={!!working} onClick={() => void choosePath('ytdlpPath', 'Choose the yt-dlp program')}>
                Locate…
              </Button>
            )}
          </ToolRow>
          <ToolRow
            name="ffmpeg"
            purpose="Joins video and audio, converts formats, embeds subtitles and cover art."
            info={binaries?.ffmpeg}
            busy={progressText('ffmpeg')}
          >
            {!binaries?.ffmpeg.path && (
              <Button variant="primary" icon="download" disabled={!!working} onClick={() => void run('ffmpeg')}>
                Download ffmpeg
              </Button>
            )}
            {binaries?.ffmpeg.source === 'managed' && (
              <Button disabled={!!working} onClick={() => void run('ffmpeg')}>
                Download again
              </Button>
            )}
            {settings.ffmpegPath ? (
              <Button variant="ghost" disabled={!!working} onClick={() => void clearPath('ffmpegPath')}>
                Use automatic
              </Button>
            ) : (
              <Button variant="ghost" disabled={!!working} onClick={() => void choosePath('ffmpegPath', 'Choose the ffmpeg program')}>
                Locate…
              </Button>
            )}
          </ToolRow>
          <RuntimeRow disabled={!!working} />
        </div>
      </section>

      <section className="stack" style={{ gap: 10 }}>
        <div>
          <h2 className="section-title">Default download options</h2>
          <p className="muted" style={{ marginTop: 4 }}>
            What a new download starts from. Whatever you choose while adding a download is remembered here too.
          </p>
        </div>
        <div className="card" style={{ overflow: 'hidden' }}>
          <OptionsForm basics options={settings.defaults} onChange={(patch) => void updateSettings({ defaults: { ...settings.defaults, ...patch }, lastPresetId: '' })} />
        </div>
      </section>

      <p className="faint selectable">
        Siphon {app.appVersion} · settings, presets and history live in {shortPath(app.dataDir)}
      </p>
    </div>
  );
}
