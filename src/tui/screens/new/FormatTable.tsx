// Every format yt-dlp found for a video, to pick exact streams from.

import { useKeys } from '../../hooks/useKeys';
import { bitrateLabel, codecLabel, formatBytes, resolutionLabel } from '../../../core/format';
import type { DownloadOptions, FormatInfo, VideoInfo } from '../../../core/types';
import { Frame } from '../../components/Frame';
import { Line, seg, spread } from '../../components/Line';
import { useApp } from '../../context';
import { useListNav } from '../../hooks/useListNav';
import { clean, fit, fitRight, truncate } from '../../text';
import { colors, glyph } from '../../theme';

/** Video formats tallest first, then audio-only formats best first. */
export function sortFormats(formats: FormatInfo[], audioOnly: boolean): FormatInfo[] {
  const rate = (f: FormatInfo) => f.tbr ?? f.abr ?? 0;
  const video = formats.filter((f) => f.hasVideo).sort((a, b) => (b.height ?? 0) - (a.height ?? 0) || (b.fps ?? 0) - (a.fps ?? 0) || rate(b) - rate(a));
  const audio = formats.filter((f) => !f.hasVideo && f.hasAudio).sort((a, b) => rate(b) - rate(a));
  return audioOnly ? [...audio, ...video.filter((f) => f.hasAudio)] : [...video, ...audio];
}

export function formatKind(f: FormatInfo): string {
  if (f.hasVideo && f.hasAudio) return 'video+audio';
  return f.hasVideo ? 'video only' : 'audio only';
}

export function codecText(f: FormatInfo): string {
  return [codecLabel(f.vcodec), codecLabel(f.acodec)].filter(Boolean).join(' + ') || '?';
}

function sizeText(f: FormatInfo): string {
  const size = formatBytes(f.filesize);
  return size ? `${f.filesizeApprox ? '~' : ''}${size}` : '';
}

function describe(f: FormatInfo | undefined): string {
  if (!f) return '';
  return [resolutionLabel(f), codecText(f), bitrateLabel(f.tbr ?? f.abr), sizeText(f)].filter(Boolean).join(', ');
}

export interface FormatTableProps {
  info: VideoInfo;
  options: DownloadOptions;
  onChange(next: DownloadOptions): void;
  onDone(): void;
}

const COLUMNS = { pick: 4, id: 10, ext: 6, res: 9, kind: 12, codec: 15, rate: 10, size: 10 };

export function FormatTable({ info, options, onChange, onDone }: FormatTableProps) {
  const app = useApp();
  const { width: cells, height } = app.size;
  const audioMode = options.mode === 'audio';
  const formats = sortFormats(info.formats, audioMode);
  const page = Math.max(1, height - 4);
  const picked = formats.findIndex((f) => f.id === (audioMode ? options.formatAudioId : options.formatVideoId || options.formatAudioId));
  const nav = useListNav(formats.length, page, Math.max(0, picked));
  const byId = (id: string) => info.formats.find((f) => f.id === id);

  const toggle = (f: FormatInfo) => {
    if (audioMode || !f.hasVideo) onChange({ ...options, formatAudioId: options.formatAudioId === f.id ? '' : f.id, customFormat: '' });
    else onChange({ ...options, formatVideoId: options.formatVideoId === f.id ? '' : f.id, customFormat: '' });
  };

  useKeys((input, key) => {
    if (key.escape || input === 'd') return onDone();
    if (nav.handle(input, key)) return;
    if (input === 'c') return onChange({ ...options, formatVideoId: '', formatAudioId: '' });
    const f = formats[nav.index];
    if (f && (key.return || input === ' ')) toggle(f);
  });

  const narrow = cells < 92;
  const fixed = 2 + COLUMNS.pick + COLUMNS.id + COLUMNS.ext + COLUMNS.res + (narrow ? 0 : COLUMNS.kind) + COLUMNS.codec + COLUMNS.rate + COLUMNS.size;
  const noteCells = Math.max(0, cells - fixed);
  const cellsFor = (pick: string, f: { id: string; ext: string; res: string; kind: string; codec: string; rate: string; size: string; note: string }) =>
    fit(pick, COLUMNS.pick) +
    fit(f.id, COLUMNS.id) +
    fit(f.ext, COLUMNS.ext) +
    fit(f.res, COLUMNS.res) +
    (narrow ? '' : fit(f.kind, COLUMNS.kind)) +
    fit(f.codec, COLUMNS.codec) +
    fitRight(f.rate, COLUMNS.rate - 1) +
    ' ' +
    fitRight(f.size, COLUMNS.size - 1) +
    ' ' +
    truncate(f.note, noteCells);

  const video = byId(options.formatVideoId);
  const audio = byId(options.formatAudioId);
  let summary: string;
  if (audioMode) summary = audio ? `Audio: ${audio.id} (${describe(audio)})` : 'Nothing picked: the best audio stream is used.';
  else if (video || audio) summary = [video && `Video: ${video.id} (${describe(video)})`, audio && `Audio: ${audio.id} (${describe(audio)})`].filter(Boolean).join('   ');
  else summary = 'Nothing picked: the quality setting decides. Pick one video and one audio row.';
  const range = formats.length > page ? `${nav.offset + 1}-${Math.min(formats.length, nav.offset + page)} of ${formats.length}` : `${formats.length} formats`;

  return (
    <Frame
      title="New download > Formats"
      hints={[
        { keys: 'Up/Down', label: 'Move' },
        { keys: 'Space', label: 'Pick or unpick' },
        { keys: 'c', label: 'Clear picks' },
        { keys: 'Esc', label: 'Done' },
      ]}
    >
      <Line segs={spread([seg(truncate(summary, cells - range.length - 2), { color: video || audio ? colors.ok : undefined })], [seg(range, { dim: true })], cells)} />
      <Line />
      <Line segs={[seg(`  ${cellsFor('', { id: 'ID', ext: 'EXT', res: 'RES', kind: 'KIND', codec: 'CODEC', rate: 'BITRATE', size: 'SIZE', note: 'NOTE' })}`, { dim: true, bold: true })]} />
      {formats.length ? (
        formats.slice(nav.offset, nav.offset + page).map((f, i) => {
          const active = nav.offset + i === nav.index;
          const isVideoPick = !audioMode && f.id === options.formatVideoId;
          const isAudioPick = f.id === options.formatAudioId && (audioMode || !f.hasVideo);
          const pick = isVideoPick ? '[V]' : isAudioPick ? '[A]' : '[ ]';
          // The site's note usually just repeats the resolution, which already has a column.
          const plainNote = clean(f.note);
          const note = [f.dynamicRange && f.dynamicRange !== 'SDR' ? f.dynamicRange : '', f.language ?? '', /^\d+p\d*$/.test(plainNote) ? '' : plainNote].filter(Boolean).join(' ');
          const text = cellsFor(pick, {
            id: f.id,
            ext: f.ext,
            res: resolutionLabel(f),
            kind: formatKind(f),
            codec: codecText(f),
            rate: bitrateLabel(f.tbr ?? f.abr),
            size: sizeText(f),
            note,
          });
          return (
            <Line
              key={f.id}
              segs={[seg(active ? `${glyph.marker} ` : '  ', { color: colors.accent, bold: true }), seg(text, { bold: active, color: isVideoPick || isAudioPick ? colors.ok : undefined })]}
            />
          );
        })
      ) : (
        <Line segs={[seg('  yt-dlp listed no formats for this video.', { dim: true })]} />
      )}
    </Frame>
  );
}
