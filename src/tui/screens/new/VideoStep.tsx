// One video was found: show what it is and let the main choices be made in place.

import { formatDuration } from '../../../core/format';
import { AUDIO_FORMATS, AUDIO_QUALITIES, CONTAINERS } from '../../../core/options';
import type { DownloadOptions, Quality, VideoInfo } from '../../../core/types';
import type { PickerItem } from '../../components/Dialogs';
import { Form, formHints, useFormState, type Field } from '../../components/Form';
import { Frame } from '../../components/Frame';
import { Line, seg } from '../../components/Line';
import { useApp } from '../../context';
import { expandHome, homeDir } from '../../keys';
import { useState } from 'react';
import { CommandPreview, CommandView } from '../../options/OptionsEditor';
import { clean, tildify, truncate } from '../../text';
import { glyph } from '../../theme';

/** Only the sizes this video really has, plus Best and Smallest. */
export function qualityChoices(heights: number[], current: string): PickerItem[] {
  const top = heights[0];
  const choices: PickerItem[] = [{ value: 'best', label: top ? `Best available (${top}p)` : 'Best available' }];
  const listed = [...heights];
  const wanted = Number(current);
  const missing = Number.isFinite(wanted) && wanted > 0 && !heights.includes(wanted);
  if (missing) listed.push(wanted);
  listed.sort((a, b) => b - a);
  for (const h of listed) {
    if (missing && h === wanted) {
      const lower = heights.find((x) => x < wanted);
      choices.push({ value: String(h), label: `${h}p (not offered)`, hint: lower ? `This video has no ${h}p, so ${lower}p is used` : `This video has nothing at or below ${h}p` });
    } else {
      choices.push({ value: String(h), label: `${h}p` });
    }
  }
  choices.push({ value: 'worst', label: 'Smallest file' });
  return choices;
}

function uploadDate(raw: string | undefined): string {
  return raw && /^\d{8}$/.test(raw) ? `${raw.slice(0, 4)}-${raw.slice(4, 6)}-${raw.slice(6)}` : '';
}

export function videoFacts(info: VideoInfo): string {
  const parts = [clean(info.uploader), info.isLive ? 'Live now' : formatDuration(info.duration), info.extractor ?? '', uploadDate(info.uploadDate)];
  if (info.heights.length) parts.push(`up to ${info.heights[0]}p`);
  if (info.chapterCount) parts.push(`${info.chapterCount} chapters`);
  return parts.filter(Boolean).join(` ${glyph.dot} `);
}

export interface VideoStepProps {
  info: VideoInfo;
  /** Remembers the selected row while another screen is open on top. */
  memory: { focus?: string };
  options: DownloadOptions;
  presetName?: string;
  onChange(next: DownloadOptions): void;
  onAdd(): void;
  onBack(): void;
  onFormats(): void;
  onOptions(): void;
  onPreset(): void;
}

export function VideoStep({ info, memory, options, presetName, onChange, onAdd, onBack, onFormats, onOptions, onPreset }: VideoStepProps) {
  const app = useApp();
  const { width: cells, height } = app.size;
  const form = useFormState(memory.focus ?? 'quality');
  memory.focus = form.focus;
  const [showCommand, setShowCommand] = useState(false);
  const o = options;
  const patch = (change: Partial<DownloadOptions>) => onChange({ ...o, ...change });
  const audio = o.mode === 'audio';
  const custom = o.customFormat.trim();
  const exact = audio ? o.formatAudioId : [o.formatVideoId && `video ${o.formatVideoId}`, o.formatAudioId && `audio ${o.formatAudioId}`].filter(Boolean).join(' + ');
  const overridden = !!(custom || exact);
  const lossy = AUDIO_FORMATS.find((f) => f.value === o.audioFormat)?.lossy ?? false;
  const subs = info.subtitleLangs;

  const fields: Field[] = [
    {
      kind: 'select',
      key: 'mode',
      label: 'Download',
      value: o.mode,
      choices: [
        { value: 'video', label: 'Video with audio' },
        { value: 'audio', label: 'Audio only' },
      ],
      set: (value) => patch({ mode: value as DownloadOptions['mode'] }),
      hint: 'Audio only extracts the sound track and skips the picture.',
    },
  ];
  if (!audio) {
    fields.push(
      {
        kind: 'select',
        key: 'quality',
        label: 'Quality',
        value: o.quality,
        choices: qualityChoices(info.heights, o.quality),
        set: (value) => patch({ quality: value as Quality }),
        muted: overridden,
        hint: overridden ? 'Ignored: an exact or custom format is set. Clear it to use this.' : 'Only the sizes this video has are listed.',
      },
      {
        kind: 'select',
        key: 'container',
        label: 'Container',
        value: o.container,
        choices: CONTAINERS.map((c) => ({ value: c.value, label: c.label, hint: c.hint })),
        set: (value) => patch({ container: value as DownloadOptions['container'] }),
        hint: 'The file type video and audio are merged into.',
      },
    );
  } else {
    fields.push({
      kind: 'select',
      key: 'audioFormat',
      label: 'Audio format',
      value: o.audioFormat,
      choices: AUDIO_FORMATS.map((f) => ({ value: f.value, label: f.label })),
      set: (value) => patch({ audioFormat: value as DownloadOptions['audioFormat'] }),
      hint: 'What the sound track is converted to. Original keeps the stream as the site sends it.',
    });
    if (lossy) {
      fields.push({
        kind: 'select',
        key: 'audioQuality',
        label: 'Audio quality',
        value: o.audioQuality,
        choices: AUDIO_QUALITIES.some((q) => q.value === o.audioQuality) ? AUDIO_QUALITIES : [...AUDIO_QUALITIES, { value: o.audioQuality, label: o.audioQuality }],
        set: (value) => patch({ audioQuality: value }),
        hint: 'Bitrate for the converted audio.',
      });
    }
  }
  fields.push(
    {
      kind: 'action',
      key: 'formats',
      label: 'Exact format',
      value: custom ? `Custom expression: ${custom}` : exact ? `Picked: ${exact}` : `Not set. Enter to choose from ${info.formats.length} formats`,
      run: onFormats,
      hint: 'Pick the precise video and audio streams from the full format table.',
    },
    {
      kind: 'toggle',
      key: 'subsEnabled',
      label: 'Subtitles',
      value: o.subsEnabled,
      set: (value) => patch({ subsEnabled: value }),
      muted: !subs.length && !info.autoSubtitleLangs.length,
      hint: subs.length
        ? `Available: ${subs.slice(0, 12).join(', ')}${subs.length > 12 ? ` and ${subs.length - 12} more` : ''}. Taking: ${o.subsLangs || 'all'}.`
        : info.autoSubtitleLangs.length
          ? 'Only auto-generated captions exist. Turn on "Include auto-generated" under all options to get them.'
          : 'This video has no subtitles.',
    },
    { kind: 'action', key: 'preset', label: 'Preset', value: presetName ?? 'None', run: onPreset, hint: 'Apply one of your saved combinations of options.' },
    {
      kind: 'text',
      key: 'outputDir',
      label: 'Save to',
      value: tildify(o.outputDir, homeDir),
      set: (value) => {
        const dir = expandHome(value);
        if (dir) patch({ outputDir: dir });
        else app.notify('The folder cannot be empty, so the previous one was kept.', 'warn');
      },
      hint: 'Folder for this download only. The default folder is under Settings.',
    },
    { kind: 'action', key: 'options', label: 'All options', value: 'Subtitles, trimming, SponsorBlock, network, cookies...', run: onOptions, hint: 'Every yt-dlp option Siphon knows, for this download only.' },
    { kind: 'action', key: 'add', label: 'Add to queue', button: true, run: onAdd, hint: 'Starts right away if a download slot is free.' },
  );

  const hints = formHints(fields, form);
  if (form.mode === 'browse') hints.push({ keys: 'd', label: 'Download' }, { keys: 'f', label: 'Formats' }, { keys: 'o', label: 'All options' }, { keys: 'p', label: 'Preset' }, { keys: 'c', label: 'Command' }, { keys: 'Esc', label: 'Back' });

  if (showCommand) return <CommandView title="New download" options={o} url={info.url} onClose={() => setShowCommand(false)} />;

  const previewRows = height >= 20 ? 3 : 2;
  const formHeight = Math.max(4, height - 3 - previewRows - 1);

  return (
    <Frame title="New download" hints={hints}>
      <Line segs={[seg(truncate(clean(info.title), cells), { bold: true })]} />
      <Line segs={[seg(truncate(videoFacts(info), cells), { dim: true })]} />
      <Line />
      <Form
        fields={fields}
        state={form}
        width={cells}
        height={formHeight}
        onCancel={onBack}
        onKey={(input) => {
          if (input === 'd') onAdd();
          else if (input === 'f') onFormats();
          else if (input === 'o') onOptions();
          else if (input === 'p') onPreset();
          else if (input === 'c') setShowCommand(true);
        }}
      />
      <Line segs={[seg(glyph.rule.repeat(2), { dim: true }), seg(' Command ', { bold: true }), seg(glyph.rule.repeat(Math.max(0, cells - 11)), { dim: true })]} />
      <CommandPreview options={o} url={info.url} cells={cells} rows={previewRows} />
    </Frame>
  );
}
