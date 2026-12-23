// The full options editor, used for one download and for the saved defaults alike.
// Shows the exact yt-dlp command the current choices produce.

import { useKeys } from '../hooks/useKeys';
import { useState } from 'react';
import { commandPreview, presetOptionsFrom } from '../../core/options';
import { archivePath } from '../../core/paths';
import type { DownloadOptions } from '../../core/types';
import { Confirm, CONFIRM_HINTS, Prompt, PROMPT_HINTS } from '../components/Dialogs';
import { Form, formHints, useFormState } from '../components/Form';
import { Frame } from '../components/Frame';
import { Line, seg } from '../components/Line';
import { useApp } from '../context';
import { expandHome } from '../keys';
import { wrapLines } from '../text';
import { colors, glyph } from '../theme';
import { optionFields } from './fields';

export interface OptionsEditorProps {
  title: string;
  options: DownloadOptions;
  onChange(next: DownloadOptions): void;
  onDone(): void;
  /** Shown in the command preview. */
  url?: string;
  /** What "reset" restores, and how to describe it. */
  resetTo(): DownloadOptions;
  resetLabel: string;
}

export function CommandPreview({ options, url, cells, rows }: { options: DownloadOptions; url?: string; cells: number; rows: number }) {
  const { engine } = useApp();
  const command = commandPreview(options, url ?? '', { archivePath: archivePath(engine.dir) });
  const lines = wrapLines(command, cells - 2, rows);
  return (
    <>
      {Array.from({ length: rows }, (_, i) => (
        <Line key={i} segs={[seg(i === 0 ? '$ ' : '  ', { color: colors.accent, bold: true }), seg(lines[i] ?? '', { dim: true })]} />
      ))}
    </>
  );
}

/** The whole command, wrapped over as many rows as it needs. Any key goes back. */
export function CommandView({ title, options, url, onClose }: { title: string; options: DownloadOptions; url?: string; onClose(): void }) {
  const { engine, size } = useApp();
  useKeys(() => onClose());
  const command = commandPreview(options, url ?? '', { archivePath: archivePath(engine.dir) });
  const lines = wrapLines(command, size.width - 2, Math.max(1, size.height - 4));
  return (
    <Frame title={`${title} > Command`} hints={[{ keys: 'Any key', label: 'Back' }]}>
      <Line segs={[seg('This is what Siphon runs for this download, plus progress-reporting flags.', { dim: true })]} />
      <Line />
      {lines.map((line, i) => (
        <Line key={i} segs={[seg(i === 0 ? '$ ' : '  ', { color: colors.accent, bold: true }), line]} />
      ))}
    </Frame>
  );
}

export function OptionsEditor({ title, options, onChange, onDone, url, resetTo, resetLabel }: OptionsEditorProps) {
  const app = useApp();
  const { width: cells, height } = app.size;
  const form = useFormState();
  const [modal, setModal] = useState<'save' | 'reset' | 'command' | null>(null);

  const patch = (change: Partial<DownloadOptions>) => {
    const next = { ...options, ...change };
    if ('outputDir' in change) {
      next.outputDir = expandHome(change.outputDir ?? '');
      if (!next.outputDir) {
        next.outputDir = options.outputDir;
        app.notify('The folder cannot be empty, so the previous one was kept.', 'warn');
      }
    }
    onChange(next);
  };
  const fields = optionFields(options, patch);

  if (modal === 'command') return <CommandView title={title} options={options} url={url} onClose={() => setModal(null)} />;
  if (modal === 'save') {
    return (
      <Frame title={`${title} > Save as preset`} hints={PROMPT_HINTS}>
        <Line />
        <Prompt
          title="Name for the new preset"
          detail="Saves every option here, folder included. Exact formats, trim times and playlist items are left out."
          placeholder="For example: Lectures 720p"
          width={cells}
          onCancel={() => setModal(null)}
          onSubmit={(name) => {
            if (!name.trim()) return app.notify('Type a name first, or press Esc to cancel.', 'warn');
            const preset = app.engine.store.savePreset({ name, options: presetOptionsFrom(options) });
            app.notify(`Saved preset "${preset.name}".`, 'ok');
            setModal(null);
          }}
        />
      </Frame>
    );
  }
  if (modal === 'reset') {
    return (
      <Frame title={`${title} > Reset`} hints={CONFIRM_HINTS}>
        <Line />
        <Confirm
          title="Reset these options?"
          detail={`Every option on this screen goes back to ${resetLabel}.`}
          width={cells}
          onNo={() => setModal(null)}
          onYes={() => {
            onChange(resetTo());
            setModal(null);
            app.notify(`Options reset to ${resetLabel}.`);
          }}
        />
      </Frame>
    );
  }

  const previewRows = height >= 20 ? 3 : 2;
  const hints = formHints(fields, form);
  if (form.mode === 'browse') {
    hints.push({ keys: 'Tab', label: 'Next group' }, { keys: 'c', label: 'Full command' }, { keys: 's', label: 'Save as preset' }, { keys: 'r', label: 'Reset' }, { keys: 'Esc', label: 'Done' });
  }

  return (
    <Frame title={title} hints={hints}>
      <Form
        fields={fields}
        state={form}
        width={cells}
        height={height - previewRows - 1}
        onCancel={onDone}
        onKey={(input) => {
          if (input === 's') setModal('save');
          else if (input === 'r') setModal('reset');
          else if (input === 'c') setModal('command');
        }}
      />
      <Line segs={[seg(glyph.rule.repeat(2), { dim: true }), seg(' Command ', { bold: true }), seg(glyph.rule.repeat(Math.max(0, cells - 11)), { dim: true })]} />
      <CommandPreview options={options} url={url} cells={cells} rows={previewRows} />
    </Frame>
  );
}
