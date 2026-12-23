// Settings: where files go, how many downloads run at once, defaults and tools.

import { useState } from 'react';
import { summarizeOptions } from '../../core/options';
import { Form, formHints, useFormState, type Field } from '../components/Form';
import { Frame } from '../components/Frame';
import { useApp } from '../context';
import { expandHome, handleTabKey, homeDir, TAB_HINTS } from '../keys';
import { tildify } from '../text';
import { colors } from '../theme';
import { appVersion } from '../version';
import { RUNTIME_LABELS } from './ToolsScreen';

export function SettingsScreen() {
  const app = useApp();
  const { engine, binaries } = app;
  const { store } = engine;
  const { width: cells, height } = app.size;
  const form = useFormState(app.memory.get('settings.focus') as string | undefined);
  app.memory.set('settings.focus', form.focus);
  const settings = store.settings;

  // Re-render after a change: the store is a plain object, not React state.
  const [, setTick] = useState(0);
  const refresh = () => setTick((t) => t + 1);

  const toolValue = (name: string, info: { path: string | null; version: string | null } | undefined) =>
    !info ? 'Checking...' : info.path ? `${name} ${info.version ?? ''}`.trim() : `${name} not found`;
  const missing = binaries && (!binaries.ytdlp.path || !binaries.ffmpeg.path || binaries.jsRuntime.kind === 'none');

  const setPath = (key: 'ytdlpPath' | 'ffmpegPath', value: string) => {
    store.updateSettings({ [key]: expandHome(value) });
    refresh();
    void engine.refreshBinaries().then((status) => {
      const info = key === 'ytdlpPath' ? status.ytdlp : status.ffmpeg;
      if (value && info.source !== 'custom') app.notify(`"${value}" is not a program that can be run, so the automatic choice is used instead.`, 'warn');
      else app.notify(value ? `Using ${info.path}.` : 'Back to finding it automatically.', 'ok');
    });
  };

  const fields: Field[] = [
    { kind: 'section', label: 'Downloads' },
    {
      kind: 'text',
      key: 'outputDir',
      label: 'Download folder',
      hint: 'Where new downloads are saved. The folder is created if it does not exist.',
      value: tildify(settings.defaults.outputDir, homeDir),
      set: (value) => {
        const dir = expandHome(value);
        if (!dir) return app.notify('The download folder cannot be empty.', 'warn');
        store.updateSettings({ defaults: { ...settings.defaults, outputDir: dir } });
        refresh();
        app.notify(`New downloads go to ${dir}.`, 'ok');
      },
    },
    {
      kind: 'select',
      key: 'maxConcurrent',
      label: 'Downloads at once',
      hint: 'How many downloads run at the same time. The rest wait in the queue.',
      value: String(settings.maxConcurrent),
      choices: [1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({ value: String(n), label: String(n) })),
      set: (value) => {
        const next = store.updateSettings({ maxConcurrent: Number(value) });
        engine.manager.setMaxConcurrent(next.maxConcurrent);
        refresh();
      },
    },
    {
      kind: 'action',
      key: 'defaults',
      label: 'Default options',
      value: `${summarizeOptions(settings.defaults)}  (Enter to edit all options)`,
      hint: 'Quality, format, subtitles, network and everything else a new download starts with.',
      run: () => app.push({ name: 'defaults' }),
    },
    {
      kind: 'toggle',
      key: 'clipboardWatch',
      label: 'Offer clipboard links',
      hint: 'When you start a new download, offer the link that is on the clipboard.',
      value: settings.clipboardWatch,
      set: (value) => {
        store.updateSettings({ clipboardWatch: value });
        refresh();
      },
    },
    { kind: 'section', label: 'Tools' },
    {
      kind: 'action',
      key: 'tools',
      label: 'Tools and JS runtime',
      value: binaries
        ? `${toolValue('yt-dlp', binaries.ytdlp)}, ${toolValue('ffmpeg', binaries.ffmpeg)}, ${binaries.jsRuntime.kind === 'none' ? 'no JS runtime' : `${RUNTIME_LABELS[binaries.jsRuntime.kind]} ${binaries.jsRuntime.version ?? ''}`.trim()}${missing ? '  (Enter to fix)' : ''}`
        : 'Checking...',
      hint: 'See what was found, download a missing tool, update yt-dlp, or choose the JavaScript runtime.',
      run: () => app.push({ name: 'tools' }),
    },
    {
      kind: 'text',
      key: 'ytdlpPath',
      label: 'yt-dlp path',
      placeholder: 'Automatic',
      hint: 'Leave empty to find yt-dlp automatically. Set a full path to use one specific copy.',
      value: settings.ytdlpPath,
      set: (value) => setPath('ytdlpPath', value),
    },
    {
      kind: 'text',
      key: 'ffmpegPath',
      label: 'ffmpeg path',
      placeholder: 'Automatic',
      hint: 'Leave empty to find ffmpeg automatically. Set a full path to use one specific copy.',
      value: settings.ffmpegPath,
      set: (value) => setPath('ffmpegPath', value),
    },
    { kind: 'section', label: 'About' },
    { kind: 'info', key: 'version', label: 'Siphon', value: `Version ${appVersion()}` },
    { kind: 'info', key: 'data', label: 'Settings and history', value: tildify(engine.dir, homeDir), color: colors.muted },
  ];

  const hints = formHints(fields, form);
  if (form.mode === 'browse') hints.push({ keys: 'n', label: 'New download' }, ...TAB_HINTS);

  return (
    <Frame hints={hints}>
      <Form fields={fields} state={form} width={cells} height={height} onCancel={() => app.setTab('queue')} onKey={(input, key) => handleTabKey(app, input, key)} />
    </Frame>
  );
}
