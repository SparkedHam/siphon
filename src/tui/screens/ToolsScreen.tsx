// The programs Siphon drives: yt-dlp, ffmpeg and a JavaScript runtime.

import { useRef, useState } from 'react';
import { managedBinDir } from '../../core/paths';
import type { BinaryInfo, BinaryStatus, JsRuntimeChoice, JsRuntimeInfo } from '../../core/types';
import type { PickerItem } from '../components/Dialogs';
import { Form, formHints, useFormState, type Field } from '../components/Form';
import { Frame } from '../components/Frame';
import { Line, seg, type SegLike } from '../components/Line';
import { useSpinner } from '../components/Spinner';
import { useApp } from '../context';
import { installerReadout, useInstaller } from '../hooks/useInstaller';
import { expandHome, homeDir } from '../keys';
import { fit, tildify, truncateMiddle, wrapLines } from '../text';
import { colors, progressBar } from '../theme';

const SOURCE: Record<string, string> = {
  system: 'installed on this computer',
  managed: "Siphon's own copy",
  custom: 'path set in Settings',
};

const RUNTIME_SOURCE: Record<string, string> = {
  system: 'installed on this computer',
  builtin: 'the Node.js running Siphon',
  custom: 'path set below',
};

export const RUNTIME_LABELS: Record<JsRuntimeChoice, string> = {
  auto: 'Automatic',
  deno: 'Deno',
  node: 'Node.js',
  bun: 'Bun',
  quickjs: 'QuickJS',
  builtin: 'Built in',
  none: 'None',
};

const RUNTIME_ORDER: JsRuntimeChoice[] = ['auto', 'deno', 'node', 'bun', 'quickjs', 'builtin', 'none'];

const NAME_CELLS = 12;
const STATE_CELLS = 7;
const VERSION_CELLS = 16;
const SOURCE_CELLS = 28;

export function toolRow(name: string, info: BinaryInfo, cells: number): SegLike[] {
  const label = seg(fit(name, NAME_CELLS), { bold: true });
  if (!info.path) return [label, seg('Not found', { color: colors.warn, bold: true })];
  const pathCells = Math.max(0, cells - NAME_CELLS - STATE_CELLS - VERSION_CELLS - SOURCE_CELLS);
  return [
    label,
    seg(fit('Found', STATE_CELLS), { color: colors.ok }),
    fit(info.version ?? 'unknown version', VERSION_CELLS),
    seg(fit(SOURCE[info.source ?? ''] ?? '', SOURCE_CELLS), { dim: true }),
    seg(truncateMiddle(tildify(info.path, homeDir), pathCells), { dim: true }),
  ];
}

export function runtimeRow(runtime: JsRuntimeInfo, cells: number): SegLike[] {
  const label = seg(fit('JS runtime', NAME_CELLS), { bold: true });
  if (runtime.kind === 'none' || !runtime.path) {
    return [label, seg(runtime.requested === 'none' ? 'Turned off' : 'Not found', { color: colors.warn, bold: true })];
  }
  const pathCells = Math.max(0, cells - NAME_CELLS - STATE_CELLS - VERSION_CELLS - SOURCE_CELLS);
  return [
    label,
    seg(fit('Found', STATE_CELLS), { color: colors.ok }),
    fit(`${RUNTIME_LABELS[runtime.kind]} ${runtime.version ?? ''}`.trim(), VERSION_CELLS),
    seg(fit(RUNTIME_SOURCE[runtime.source ?? ''] ?? '', SOURCE_CELLS), { dim: true }),
    seg(truncateMiddle(tildify(runtime.path, homeDir), pathCells), { dim: true }),
  ];
}

/** The runtime choices, with the ones this computer does not have marked "not found". */
export function runtimeChoices(runtime: JsRuntimeInfo | undefined): PickerItem[] {
  return RUNTIME_ORDER.map((choice) => {
    const label = RUNTIME_LABELS[choice];
    if (choice === 'auto') return { value: choice, label, hint: 'Uses the best one found' };
    if (choice === 'none') return { value: choice, label, hint: 'YouTube will be missing formats' };
    const found = runtime?.available[choice];
    // A path typed below counts as having it, even when it is not installed in the usual places.
    if (!found && runtime?.source === 'custom' && runtime.requested === choice && runtime.path) {
      return { value: choice, label, hint: tildify(runtime.path, homeDir) };
    }
    if (!found) return { value: choice, label: `${label} (not found)`, hint: 'Not on this computer' };
    return { value: choice, label, hint: choice === 'builtin' ? 'The Node.js that is running Siphon' : tildify(found, homeDir) };
  });
}

/** Plain words for what the runtime setting led to, or null when there is nothing to say. */
export function runtimeNotice(runtime: JsRuntimeInfo): { text: string; color?: string } | null {
  const asked = RUNTIME_LABELS[runtime.requested];
  if (runtime.requested === 'none') {
    return { text: 'No JavaScript runtime is used, as chosen. YouTube will be missing formats, often the best ones.', color: colors.warn };
  }
  if (runtime.kind === 'none') {
    const lead = runtime.fellBack ? `${asked} was not found, and neither was any other runtime.` : 'No JavaScript runtime was found.';
    return { text: `${lead} YouTube will be missing formats. Install Deno or Node.js, then press r.`, color: colors.warn };
  }
  if (runtime.fellBack) {
    return {
      text: `${asked} was not found on this computer, so ${RUNTIME_LABELS[runtime.kind]} is used instead. Install ${asked}, set its path below, or choose another runtime.`,
      color: colors.warn,
    };
  }
  return null;
}

function allPresent(status: BinaryStatus): boolean {
  return !!status.ytdlp.path && !!status.ffmpeg.path && status.jsRuntime.kind !== 'none';
}

export function ToolsScreen() {
  const app = useApp();
  const { engine, binaries } = app;
  const { store } = engine;
  const { width: cells, height } = app.size;
  const installer = useInstaller(engine);
  const [checking, setChecking] = useState(false);
  const [, setRevision] = useState(0);
  const spinner = useSpinner(!!installer.state.busy || checking);
  const form = useFormState('jsRuntime');
  const busy = !!installer.state.busy;

  const hasYtdlp = !!binaries?.ytdlp.path;
  const hasFfmpeg = !!binaries?.ffmpeg.path;
  const settings = store.settings;
  const pathUsed = settings.jsRuntime !== 'auto' && settings.jsRuntime !== 'builtin' && settings.jsRuntime !== 'none';

  // Each check runs yt-dlp, ffmpeg and the runtime, which takes a second or two. Changes made
  // meanwhile wait for one more check at the end, so an older answer can never arrive last.
  const check = useRef({ running: false, again: false });
  const applyRuntime = (patch: { jsRuntime?: JsRuntimeChoice; jsRuntimePath?: string }) => {
    store.updateSettings(patch);
    // The store is a plain object: bump a counter so the form redraws with the new choice at once.
    setRevision((n) => n + 1);
    setChecking(true);
    if (check.current.running) {
      check.current.again = true;
      return;
    }
    check.current.running = true;
    void (async () => {
      try {
        let status = await engine.refreshBinaries();
        while (check.current.again) {
          check.current.again = false;
          status = await engine.refreshBinaries();
        }
        const { jsRuntime, jsRuntimePath } = store.settings;
        const named = jsRuntime !== 'auto' && jsRuntime !== 'builtin' && jsRuntime !== 'none';
        if (jsRuntimePath && named && status.jsRuntime.source !== 'custom') {
          app.notify(`"${jsRuntimePath}" is not a program that can be run, so the path is ignored.`, 'warn');
        }
      } catch (error) {
        app.notify(`Could not check the tools: ${(error as Error).message}`, 'error');
      } finally {
        check.current.running = false;
        setChecking(false);
      }
    })();
  };

  const fields: Field[] = [
    { kind: 'section', label: 'JavaScript runtime' },
    {
      kind: 'select',
      key: 'jsRuntime',
      label: 'Use',
      hint: 'YouTube needs a JavaScript runtime to list every format. Automatic prefers Deno, then Node.js.',
      value: settings.jsRuntime,
      choices: runtimeChoices(binaries?.jsRuntime),
      set: (value) => applyRuntime({ jsRuntime: value as JsRuntimeChoice }),
    },
    {
      kind: 'text',
      key: 'jsRuntimePath',
      label: 'Custom path',
      placeholder: pathUsed ? 'Not set (found automatically)' : 'Not used with this choice',
      muted: !pathUsed,
      hint: 'Optional: the full path of the chosen runtime when it is somewhere unusual. Ignored for Automatic, Built in and None.',
      value: settings.jsRuntimePath,
      set: (value) => applyRuntime({ jsRuntimePath: expandHome(value) }),
    },
  ];

  const hints = formHints(fields, form);
  if (form.mode === 'browse') {
    if (!busy) {
      if (hasYtdlp) hints.push({ keys: 'u', label: 'Update yt-dlp' });
      else hints.push({ keys: 'i', label: 'Download yt-dlp' });
      if (!hasFfmpeg) hints.push({ keys: 'f', label: 'Download ffmpeg' });
      hints.push({ keys: 'r', label: 'Check again' });
    }
    hints.push({ keys: 'Esc', label: 'Back' });
  }

  const notes: { text: string; color?: string }[] = [];
  const bin = tildify(managedBinDir(engine.dir), homeDir);
  if (binaries) {
    const runtime = checking ? null : runtimeNotice(binaries.jsRuntime);
    if (runtime) notes.push(runtime);
    if (!hasYtdlp) notes.push({ text: `yt-dlp does every download. Press i to download the official build (about 35 MB) into ${bin}.`, color: colors.warn });
    if (!hasFfmpeg) notes.push({ text: `ffmpeg merges video with audio and converts formats; without it only single-file formats work. Press f to download it (about 80 MB) into ${bin}.`, color: colors.warn });
    if (allPresent(binaries) && !binaries.jsRuntime.fellBack && !checking) notes.push({ text: 'Everything Siphon needs is here.', color: colors.ok });
    if (hasYtdlp && binaries.ytdlp.source === 'system') notes.push({ text: 'Update asks your installed yt-dlp to update itself. A copy from a package manager (Homebrew, apt, winget) will say to update it there instead.' });
  }

  const { state } = installer;
  const bar = state.busy && state.total ? progressBar(state.received / state.total, Math.min(40, cells - 2)) : null;
  const messageColor = state.message ? { ok: colors.ok, warn: colors.warn, error: colors.bad, info: undefined }[state.message.kind] : undefined;

  const activity: SegLike[][] = [];
  if (state.busy) {
    activity.push([seg(spinner, { color: colors.accent, bold: true }), ` ${installerReadout(state)}`]);
    if (bar) activity.push([seg(bar.full, { color: colors.accent }), seg(bar.empty, { dim: true })]);
  } else if (checking) {
    activity.push([seg(spinner, { color: colors.accent, bold: true }), ` Checking for ${RUNTIME_LABELS[settings.jsRuntime]}...`]);
  } else if (state.message) {
    for (const line of wrapLines(state.message.text, cells, 2)) activity.push([seg(line, { color: messageColor, bold: true })]);
  }

  // The list of choices needs the whole body; the notes come back when it closes.
  const picking = form.mode === 'pick';
  const formHeight = picking ? Math.max(5, height - 4) : 5;
  if (picking) activity.length = 0;
  let room = picking ? 0 : Math.max(0, height - 4 - formHeight - (activity.length ? activity.length + 1 : 0));
  const noteLines: { text: string; color?: string }[] = [];
  for (const note of notes) {
    for (const line of wrapLines(note.text, cells, 3)) {
      if (room <= 0) break;
      noteLines.push({ text: line, color: note.color });
      room--;
    }
  }

  return (
    <Frame title="Settings > Tools" hints={hints}>
      {binaries ? (
        <>
          <Line segs={toolRow('yt-dlp', binaries.ytdlp, cells)} />
          <Line segs={toolRow('ffmpeg', binaries.ffmpeg, cells)} />
          <Line segs={runtimeRow(binaries.jsRuntime, cells)} />
        </>
      ) : (
        <Line segs={['Still looking for the tools...']} />
      )}
      <Line />
      <Form
        fields={fields}
        state={form}
        width={cells}
        height={formHeight}
        onCancel={app.pop}
        onKey={(input) => {
          if (busy) return;
          if (input === 'i' && !hasYtdlp) void installer.run('ytdlp');
          else if (input === 'u' && hasYtdlp) void installer.run('update');
          else if (input === 'f' && !hasFfmpeg) void installer.run('ffmpeg');
          else if (input === 'r') void installer.run('check');
        }}
      />
      {activity.length ? (
        <>
          {activity.map((segs, i) => (
            <Line key={`a${i}`} segs={segs} />
          ))}
          <Line />
        </>
      ) : null}
      {noteLines.map((line, i) => (
        <Line key={`n${i}`} segs={[seg(line.text, { color: line.color, dim: !line.color })]} />
      ))}
    </Frame>
  );
}
