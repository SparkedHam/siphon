// A playlist or channel was found: tick the entries to download.

import { useKeys } from '../../hooks/useKeys';
import { useState } from 'react';
import { formatDuration, safeFolderName } from '../../../core/format';
import { summarizeOptions } from '../../../core/options';
import type { DownloadOptions, PlaylistInfo } from '../../../core/types';
import { Confirm, CONFIRM_HINTS } from '../../components/Dialogs';
import { Frame, type Hint } from '../../components/Frame';
import { Line, seg, spread } from '../../components/Line';
import { useApp } from '../../context';
import { useListNav } from '../../hooks/useListNav';
import { homeDir } from '../../keys';
import { clean, fit, fitRight, plural, tildify, truncate } from '../../text';
import { colors, glyph } from '../../theme';

export interface PlaylistPicks {
  selected: Set<number>;
  /** Save into a folder named after the playlist. */
  intoFolder: boolean;
  /** The row the cursor is on. */
  cursor: number;
}

export const allPicked = (count: number): PlaylistPicks => ({ selected: new Set(Array.from({ length: count }, (_, i) => i)), intoFolder: true, cursor: 0 });

/** Adding more than this many downloads at once asks first. */
const CONFIRM_ABOVE = 25;

export interface PlaylistStepProps {
  playlist: PlaylistInfo;
  options: DownloadOptions;
  presetName?: string;
  /** What is ticked. Kept by the parent so it survives a trip to the options or preset screens. */
  picks: PlaylistPicks;
  onPicks(picks: PlaylistPicks): void;
  /** Indexes into playlist.entries, and whether to save into a folder named after the playlist. */
  onAdd(selected: number[], intoFolder: boolean): void;
  onJustThisVideo(): void;
  onOptions(): void;
  onPreset(): void;
  onBack(): void;
}

/** Applies a range selection: every row between the anchor and the cursor takes the new state. */
export function applyRange(selected: Set<number>, anchor: number, cursor: number, on: boolean): Set<number> {
  const next = new Set(selected);
  for (let i = Math.min(anchor, cursor); i <= Math.max(anchor, cursor); i++) {
    if (on) next.add(i);
    else next.delete(i);
  }
  return next;
}

export function PlaylistStep({ playlist, options, presetName, picks, onPicks, onAdd, onJustThisVideo, onOptions, onPreset, onBack }: PlaylistStepProps) {
  const app = useApp();
  const { width: cells, height } = app.size;
  const entries = playlist.entries;
  const { selected, intoFolder } = picks;
  const [anchor, setAnchor] = useState<number | null>(null);
  const [confirming, setConfirming] = useState(false);
  const page = Math.max(1, height - 6);
  const nav = useListNav(entries.length, page, picks.cursor);
  picks.cursor = nav.index;
  const setSelected = (next: Set<number>) => onPicks({ ...picks, selected: next });
  const setIntoFolder = (next: boolean) => onPicks({ ...picks, intoFolder: next });

  const add = () => onAdd([...selected].sort((a, b) => a - b), intoFolder);
  const submit = () => {
    if (!selected.size) return app.notify('Nothing is ticked. Press Space on a row, or a for all.', 'warn');
    if (selected.size > CONFIRM_ABOVE) return setConfirming(true);
    add();
  };

  useKeys(
    (input, key) => {
      if (key.escape) {
        if (anchor != null) return setAnchor(null);
        return onBack();
      }
      if (nav.handle(input, key)) return;
      if (input === ' ') {
        if (anchor != null) {
          // The range takes the opposite of what the row it started on had.
          setSelected(applyRange(selected, anchor, nav.index, !selected.has(anchor)));
          return setAnchor(null);
        }
        const next = new Set(selected);
        if (next.has(nav.index)) next.delete(nav.index);
        else next.add(nav.index);
        setSelected(next);
        return nav.setIndex(Math.min(entries.length - 1, nav.index + 1));
      }
      if (input === 'v') return setAnchor(anchor == null ? nav.index : null);
      if (input === 'a') return setSelected(new Set(entries.map((_, i) => i)));
      if (input === 'n') return setSelected(new Set());
      if (input === 'i') return setSelected(new Set(entries.map((_, i) => i).filter((i) => !selected.has(i))));
      if (input === 'f') return setIntoFolder(!intoFolder);
      if (input === 'o') return onOptions();
      if (input === 'p') return onPreset();
      if (input === 's') return onJustThisVideo();
      if (key.return || input === 'd') return submit();
    },
    { isActive: !confirming },
  );

  const hints: Hint[] =
    anchor != null
      ? [
          { keys: 'Up/Down', label: 'Extend range' },
          { keys: 'Space', label: selected.has(anchor) ? 'Untick range' : 'Tick range' },
          { keys: 'Esc', label: 'Cancel range' },
        ]
      : [
          { keys: 'Space', label: 'Tick' },
          { keys: 'a', label: 'All' },
          { keys: 'n', label: 'None' },
          { keys: 'i', label: 'Invert' },
          { keys: 'v', label: 'Range' },
          { keys: 'Enter', label: `Add ${selected.size}` },
          { keys: 'f', label: 'Folder' },
          { keys: 'o', label: 'Options' },
          { keys: 'p', label: 'Preset' },
          { keys: 's', label: 'Just this video' },
          { keys: 'Esc', label: 'Back' },
        ];

  const folder = safeFolderName(playlist.title);
  const base = tildify(options.outputDir, homeDir);
  const total = entries.reduce((sum, e, i) => sum + (selected.has(i) ? e.duration ?? 0 : 0), 0);
  const range = entries.length > page ? `${nav.offset + 1}-${Math.min(entries.length, nav.offset + page)} of ${entries.length}` : '';
  const numberCells = String(entries.length).length;
  const inRange = (i: number) => anchor != null && i >= Math.min(anchor, nav.index) && i <= Math.max(anchor, nav.index);

  if (confirming) {
    return (
      <Frame title="New download > Playlist" hints={CONFIRM_HINTS}>
        <Line />
        <Confirm
          title={`Add ${selected.size} downloads?`}
          detail={`That is ${total ? `${formatDuration(total)} of video` : 'a lot'} from "${truncate(clean(playlist.title), 40)}". They are queued and run a few at a time; you can pause or cancel them from the queue.`}
          width={cells}
          onYes={add}
          onNo={() => setConfirming(false)}
        />
      </Frame>
    );
  }

  return (
    <Frame title="New download > Playlist" hints={hints}>
      <Line segs={[seg(truncate(clean(playlist.title), cells), { bold: true })]} />
      <Line
        segs={spread(
          [seg(truncate([clean(playlist.uploader), `${selected.size} of ${plural(entries.length, 'video')} ticked`, total ? formatDuration(total) : ''].filter(Boolean).join(` ${glyph.dot} `), cells - range.length - 2), { dim: true })],
          [seg(range, { dim: true })],
          cells,
        )}
      />
      <Line />
      {entries.length ? (
        entries.slice(nav.offset, nav.offset + page).map((entry, offset) => {
          const i = nav.offset + offset;
          const active = i === nav.index;
          const on = selected.has(i);
          const duration = fitRight(formatDuration(entry.duration), 8);
          const titleCells = Math.max(8, cells - 2 - 4 - numberCells - 2 - 9);
          return (
            <Line
              key={`${entry.id}-${i}`}
              segs={[
                seg(active ? `${glyph.marker} ` : inRange(i) ? '| ' : '  ', { color: colors.accent, bold: true }),
                seg(`${on ? glyph.on : glyph.off} `, { color: on ? colors.ok : undefined }),
                seg(`${String(entry.index).padStart(numberCells)}  `, { dim: true }),
                seg(fit(clean(entry.title), titleCells), { bold: active, dim: !on && !active }),
                seg(` ${duration}`, { dim: true }),
              ]}
            />
          );
        })
      ) : (
        <Line segs={[seg('  yt-dlp found no videos in this playlist.', { color: colors.warn })]} />
      )}
      {Array.from({ length: Math.max(0, page - Math.max(1, Math.min(page, entries.length - nav.offset))) }, (_, i) => (
        <Line key={`pad-${i}`} />
      ))}
      <Line segs={[seg(glyph.rule.repeat(cells), { dim: true })]} />
      <Line
        segs={[
          seg(`${intoFolder ? glyph.on : glyph.off} `, { color: intoFolder ? colors.ok : undefined }),
          truncate(intoFolder ? `Save into ${base}/${folder}` : `Save straight into ${base} (press f to use a folder named after the playlist)`, cells - 4),
        ]}
      />
      <Line segs={[seg(truncate(`Options: ${summarizeOptions(options)}${presetName ? `  ${glyph.dot}  Preset: ${presetName}` : ''}`, cells), { dim: true })]} />
    </Frame>
  );
}
