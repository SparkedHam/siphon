// Step one of a new download: the link box, plus the preset and options it will use.

import { useKeys } from '../../hooks/useKeys';
import { Box } from 'ink';
import { useEffect, useState } from 'react';
import { extractUrls } from '../../../core/format';
import { summarizeOptions } from '../../../core/options';
import type { DownloadOptions } from '../../../core/types';
import { readClipboard } from '../../clipboard';
import { Frame, type Hint } from '../../components/Frame';
import { Line, seg } from '../../components/Line';
import { TextInput } from '../../components/TextInput';
import { useApp } from '../../context';
import { homeDir } from '../../keys';
import { fit, plural, tildify, truncate, truncateMiddle, wrapLines } from '../../text';
import { colors, glyph } from '../../theme';

/** Links in the box. A bare "youtube.com/..." with no scheme is accepted as https. */
export function linksIn(text: string): string[] {
  const found = extractUrls(text);
  if (found.length) return found;
  const bare = text.trim();
  return /^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(bare) ? [`https://${bare}`] : [];
}

export interface UrlStepProps {
  text: string;
  onText(text: string): void;
  options: DownloadOptions;
  presetName?: string;
  error: string;
  onSubmit(): void;
  onOptions(): void;
  onPreset(): void;
  onBack(): void;
}

const ROWS = ['url', 'preset', 'options'] as const;

export function UrlStep({ text, onText, options, presetName, error, onSubmit, onOptions, onPreset, onBack }: UrlStepProps) {
  const app = useApp();
  const { width: cells, height } = app.size;
  const [focus, setFocus] = useState(0);
  const [offered, setOffered] = useState<string[]>([]);
  const links = linksIn(text);

  const pasteClipboard = () => {
    void readClipboard().then((clip) => {
      const found = extractUrls(clip);
      const addition = found.length ? found.join(' ') : clip.trim().split(/\r?\n/)[0] ?? '';
      if (!addition) return app.notify('The clipboard is empty, or it could not be read from this terminal.', 'warn');
      onText(text.trim() ? `${text.trim()} ${addition}` : addition);
      setOffered([]);
    });
  };

  useEffect(() => {
    if (!app.engine.store.settings.clipboardWatch || text.trim()) return;
    let alive = true;
    void readClipboard().then((clip) => {
      if (alive) setOffered(extractUrls(clip));
    });
    return () => {
      alive = false;
    };
    // Only when the screen opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useKeys(
    (input, key) => {
      if (key.escape) return onBack();
      if (key.upArrow || input === 'k' || (key.tab && key.shift)) return setFocus((f) => Math.max(0, f - 1));
      if (key.downArrow || input === 'j') return setFocus((f) => Math.min(ROWS.length - 1, f + 1));
      if (key.tab) return setFocus((f) => (f + 1) % ROWS.length);
      if (input === 'p') return onPreset();
      if (input === 'o') return onOptions();
      if (key.return) return ROWS[focus] === 'preset' ? onPreset() : onOptions();
    },
    { isActive: focus !== 0 },
  );

  const hints: Hint[] =
    focus === 0
      ? [
          { keys: 'Enter', label: links.length > 1 ? `Add ${links.length} downloads` : 'Look up link' },
          { keys: 'Down', label: 'Preset and options' },
          { keys: 'Ctrl+V', label: 'Paste clipboard' },
          { keys: 'Ctrl+U', label: 'Clear' },
          { keys: 'Esc', label: 'Back' },
        ]
      : [
          { keys: 'Enter', label: ROWS[focus] === 'preset' ? 'Choose preset' : 'Edit options' },
          { keys: 'Up', label: 'Back to the link' },
          { keys: 'Esc', label: 'Back' },
        ];

  let status: { text: string; color?: string };
  if (error) status = { text: error, color: colors.bad };
  else if (links.length === 1) status = { text: 'One link. Enter looks it up so you can choose quality and format.' };
  else if (links.length > 1) status = { text: `${links.length} links. Enter adds them all to the queue with the options below.`, color: colors.ok };
  else if (text.trim()) status = { text: 'No link found yet. A link starts with http:// or https://.', color: colors.warn };
  else if (offered.length) status = { text: `The clipboard has ${plural(offered.length, 'link')}: ${truncate(offered[0], 40)}. Press Ctrl+V to use ${offered.length === 1 ? 'it' : 'them'}.`, color: colors.accent };
  else status = { text: 'Any site yt-dlp supports works: videos, playlists and channels.' };

  const statusLines = wrapLines(status.text, cells, error ? 3 : 2);
  const listRoom = Math.max(0, height - 12 - statusLines.length);
  const listed = links.length > 1 ? links.slice(0, links.length > listRoom ? Math.max(0, listRoom - 1) : listRoom) : [];
  const row = (index: number, label: string, value: string) => {
    const active = focus === index;
    return (
      <Line
        segs={[
          seg(active ? `${glyph.marker} ` : '  ', { color: colors.accent, bold: true }),
          seg(fit(label, 10), { bold: active }),
          seg(truncate(value, cells - 12), { dim: !active }),
        ]}
      />
    );
  };

  return (
    <Frame title="New download" hints={hints}>
      <Line />
      <Line segs={['Paste one or more links (separate several with spaces or new lines).']} />
      <Box borderStyle="single" borderColor={focus === 0 ? colors.accent : colors.muted} width={cells} height={3} paddingX={1} flexShrink={0}>
        <TextInput
          value={text}
          onChange={onText}
          width={cells - 4}
          isActive={focus === 0}
          placeholder="https://..."
          onSubmit={onSubmit}
          onCancel={onBack}
          onKey={(input, key) => {
            if (key.downArrow || (key.tab && !key.shift)) setFocus(1);
            else if (key.ctrl && input === 'v') pasteClipboard();
          }}
        />
      </Box>
      {statusLines.map((line, i) => (
        <Line key={`s${i}`} segs={[seg(line, { color: status.color, bold: !!error })]} />
      ))}
      {listed.map((url, i) => (
        <Line key={url} segs={[seg(`${String(i + 1).padStart(3)}. `, { dim: true }), truncateMiddle(url, cells - 5)]} />
      ))}
      {links.length > listed.length && links.length > 1 ? <Line segs={[seg(`     and ${links.length - listed.length} more`, { dim: true })]} /> : null}
      <Line />
      {row(1, 'Preset', presetName ?? 'None (your default options)')}
      {row(2, 'Options', `${summarizeOptions(options)}, saved to ${tildify(options.outputDir, homeDir)}`)}
    </Frame>
  );
}
