// Saved combinations of options: built-in ones and your own.

import { useKeys } from '../hooks/useKeys';
import { useState } from 'react';
import { applyPreset, presetOptionsFrom, summarizeOptions } from '../../core/options';
import type { DownloadOptions, Preset } from '../../core/types';
import { Confirm, CONFIRM_HINTS, Prompt, PROMPT_HINTS } from '../components/Dialogs';
import { Frame, type Hint } from '../components/Frame';
import { Line, seg, spread } from '../components/Line';
import { useApp } from '../context';
import { useListNav } from '../hooks/useListNav';
import { handleTabKey, TAB_HINTS } from '../keys';
import { OptionsEditor } from '../options/OptionsEditor';
import { fit, truncate, wrapLines } from '../text';
import { colors, glyph } from '../theme';

type Modal = { kind: 'save' } | { kind: 'rename'; preset: Preset } | { kind: 'delete'; preset: Preset } | { kind: 'default'; preset: Preset } | { kind: 'edit'; preset: Preset; options: DownloadOptions };

/** The handful of things a preset changes that are worth a line of description. */
export function describePreset(options: DownloadOptions): string {
  const parts = [summarizeOptions(options)];
  if (options.subsEnabled) parts.push(`subtitles (${options.subsLangs || 'all'})`);
  if (options.embedThumbnail) parts.push('thumbnail embedded');
  if (options.embedMetadata) parts.push('metadata embedded');
  if (options.sponsorBlockMode !== 'off') parts.push(options.sponsorBlockMode === 'remove' ? 'sponsors cut' : 'sponsors marked');
  if (options.rateLimit.trim()) parts.push(`limited to ${options.rateLimit.trim()}/s`);
  if (options.cookiesFromBrowser) parts.push(`cookies from ${options.cookiesFromBrowser}`);
  if (options.extraArgs.trim()) parts.push(`extra: ${options.extraArgs.trim()}`);
  return parts.join(', ');
}

export function PresetsScreen() {
  const app = useApp();
  const { store } = app.engine;
  const { width: cells, height } = app.size;
  const [modal, setModal] = useState<Modal | null>(null);
  const presets = store.listPresets();
  const page = Math.max(1, height - 5);
  const nav = useListNav(presets.length, page);
  const preset = presets[nav.index] as Preset | undefined;
  const defaults = store.settings.defaults;

  const readOnly = () => app.notify('Built-in presets cannot be changed. Press s to save your own from the default options.', 'warn');

  useKeys(
    (input, key) => {
      if (handleTabKey(app, input, key)) return;
      if (nav.handle(input, key)) return;
      if (key.escape) return app.setTab('queue');
      if (input === 's') return setModal({ kind: 'save' });
      if (!preset) return;
      if (key.return) return app.push({ name: 'new', options: applyPreset(defaults, preset), presetName: preset.name });
      if (input === 'd') return setModal({ kind: 'default', preset });
      if (input === 'r') return preset.builtin ? readOnly() : setModal({ kind: 'rename', preset });
      if (input === 'e') return preset.builtin ? readOnly() : setModal({ kind: 'edit', preset, options: applyPreset(defaults, preset) });
      if (input === 'x' || key.delete) return preset.builtin ? readOnly() : setModal({ kind: 'delete', preset });
    },
    { isActive: !modal },
  );

  if (modal?.kind === 'edit') {
    return (
      <OptionsEditor
        title={`Presets > ${truncate(modal.preset.name, 30)}`}
        options={modal.options}
        onChange={(next) => {
          store.savePreset({ id: modal.preset.id, name: modal.preset.name, options: presetOptionsFrom(next) });
          setModal({ ...modal, options: next });
        }}
        onDone={() => {
          setModal(null);
          app.notify(`Saved preset "${modal.preset.name}".`, 'ok');
        }}
        resetTo={() => defaults}
        resetLabel="your default options"
      />
    );
  }
  if (modal?.kind === 'save' || modal?.kind === 'rename') {
    const renaming = modal.kind === 'rename' ? modal.preset : null;
    return (
      <Frame hints={PROMPT_HINTS}>
        <Line />
        <Prompt
          title={renaming ? 'Rename preset' : 'Save the default options as a preset'}
          detail={renaming ? undefined : `Saves: ${describePreset(defaults)}`}
          initial={renaming?.name ?? ''}
          placeholder="Preset name"
          width={cells}
          onCancel={() => setModal(null)}
          onSubmit={(name) => {
            if (!name.trim()) return app.notify('Type a name first, or press Esc to cancel.', 'warn');
            if (renaming) store.savePreset({ id: renaming.id, name, options: renaming.options });
            else store.savePreset({ name, options: presetOptionsFrom(defaults) });
            app.notify(renaming ? `Renamed to "${name.trim()}".` : `Saved preset "${name.trim()}".`, 'ok');
            if (!renaming) nav.setIndex(presets.length);
            setModal(null);
          }}
        />
      </Frame>
    );
  }
  if (modal?.kind === 'delete' || modal?.kind === 'default') {
    const target = modal.preset;
    const deleting = modal.kind === 'delete';
    return (
      <Frame hints={CONFIRM_HINTS}>
        <Line />
        <Confirm
          title={deleting ? `Delete the preset "${truncate(target.name, 40)}"?` : `Make "${truncate(target.name, 40)}" the default?`}
          detail={
            deleting
              ? 'Downloads already in the queue or in history keep their options.'
              : `Every new download will start from this preset. ${target.options.outputDir ? `It also sets the download folder to ${target.options.outputDir}.` : 'Your download folder stays the same.'}`
          }
          width={cells}
          onNo={() => setModal(null)}
          onYes={() => {
            if (deleting) {
              store.deletePreset(target.id);
              app.notify(`Deleted preset "${target.name}".`);
            } else {
              store.updateSettings({ defaults: applyPreset(defaults, target), lastPresetId: target.id });
              app.notify(`"${target.name}" is now the default for new downloads.`, 'ok');
            }
            setModal(null);
          }}
        />
      </Frame>
    );
  }

  const hints: Hint[] = [
    { keys: 'Enter', label: 'Download with preset' },
    { keys: 'd', label: 'Make default' },
    { keys: 's', label: 'Save defaults as preset' },
  ];
  if (preset && !preset.builtin) hints.push({ keys: 'e', label: 'Edit' }, { keys: 'r', label: 'Rename' }, { keys: 'x', label: 'Delete' });
  hints.push(...TAB_HINTS);

  const nameCells = Math.min(46, Math.max(24, Math.floor(cells * 0.5)));
  const detail = preset ? wrapLines(`Sets: ${describePreset(applyPreset(defaults, preset))}`, cells, 2) : [];
  const visible = presets.slice(nav.offset, nav.offset + page);

  return (
    <Frame hints={hints}>
      <Line segs={spread([seg(fit('  Preset', nameCells + 3), { dim: true }), seg('What it downloads', { dim: true })], [seg(presets.length > page ? `${nav.offset + 1}-${nav.offset + visible.length} of ${presets.length}` : '', { dim: true })], cells)} />
      {visible.map((p, i) => {
        const active = nav.offset + i === nav.index;
        const kind = p.builtin ? 'Built-in' : 'Yours';
        const summary = truncate(summarizeOptions(applyPreset(defaults, p)), Math.max(0, cells - nameCells - 3 - kind.length - 2));
        return (
          <Line
            key={p.id}
            segs={spread(
              [seg(active ? `${glyph.marker} ` : '  ', { color: colors.accent, bold: true }), seg(fit(p.name, nameCells), { bold: active }), ' ', summary],
              [seg(kind, { dim: p.builtin, color: p.builtin ? undefined : colors.ok })],
              cells,
            )}
          />
        );
      })}
      {Array.from({ length: Math.max(0, page - visible.length) }, (_, i) => (
        <Line key={`pad-${i}`} />
      ))}
      <Line segs={[seg(glyph.rule.repeat(cells), { dim: true })]} />
      <Line segs={[detail[0] ?? '']} />
      <Line segs={[detail[1] ?? '']} />
    </Frame>
  );
}
