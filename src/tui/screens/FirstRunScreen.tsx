// First start on a machine without yt-dlp: offer to fetch it (and ffmpeg) before anything else.

import { useKeys } from '../hooks/useKeys';
import { useState } from 'react';
import { managedBinDir } from '../../core/paths';
import { Frame, type Hint } from '../components/Frame';
import { Line, seg } from '../components/Line';
import { useSpinner } from '../components/Spinner';
import { useApp } from '../context';
import { installerReadout, useInstaller } from '../hooks/useInstaller';
import { homeDir } from '../keys';
import { tildify, wrapLines } from '../text';
import { colors, progressBar } from '../theme';

export function FirstRunScreen({ onDone }: { onDone(): void }) {
  const app = useApp();
  const { engine, binaries } = app;
  const { width: cells } = app.size;
  const installer = useInstaller(engine);
  const { state } = installer;
  const spinner = useSpinner(!!state.busy);
  const [skippedYtdlp, setSkippedYtdlp] = useState(false);

  const needYtdlp = !binaries?.ytdlp.path && !skippedYtdlp;
  const needFfmpeg = !binaries?.ffmpeg.path;
  const step: 'ytdlp' | 'ffmpeg' | 'done' = needYtdlp ? 'ytdlp' : needFfmpeg ? 'ffmpeg' : 'done';
  const bin = tildify(managedBinDir(engine.dir), homeDir);

  useKeys((input, key) => {
    if (state.busy) return;
    if (input === 'q') return app.quitNow();
    if (step === 'done') {
      if (key.return || key.escape || input === ' ') onDone();
      return;
    }
    if (key.return) return void installer.run(step);
    if (input === 's' || key.escape) {
      if (step === 'ytdlp') setSkippedYtdlp(true);
      else onDone();
    }
  });

  const hints: Hint[] = state.busy
    ? [{ keys: 'Ctrl+C', label: 'Quit' }]
    : step === 'done'
      ? [{ keys: 'Enter', label: 'Continue' }]
      : [
          { keys: 'Enter', label: step === 'ytdlp' ? 'Download yt-dlp' : 'Download ffmpeg' },
          { keys: 's', label: 'Skip for now' },
          { keys: 'q', label: 'Quit' },
        ];

  const text: { text: string; bold?: boolean; color?: string }[] = [{ text: 'Welcome to Siphon', bold: true, color: colors.accent }, { text: '' }];
  if (step === 'ytdlp') {
    text.push(
      { text: 'yt-dlp was not found on this computer.', bold: true },
      { text: 'Siphon uses yt-dlp for every download, so nothing can start without it.' },
      { text: '' },
      { text: `Press Enter to download the official build (about 35 MB) into ${bin}.` },
      { text: 'Or press s to skip. You can install it later from Settings, Tools, or with your package manager.' },
    );
  } else if (step === 'ffmpeg') {
    text.push(
      { text: binaries?.ytdlp.path ? `yt-dlp ${binaries.ytdlp.version ?? ''} is ready.` : 'yt-dlp was skipped.', color: binaries?.ytdlp.path ? colors.ok : colors.warn },
      { text: '' },
      { text: 'ffmpeg was not found on this computer.', bold: true },
      { text: 'It merges video with audio and converts between formats. Without it, the best qualities on YouTube are not available.' },
      { text: '' },
      { text: `Press Enter to download it (about 80 MB) into ${bin}, or s to skip.` },
    );
  } else {
    text.push({ text: 'Everything is ready.', color: colors.ok, bold: true }, { text: '' }, { text: 'Press Enter to open the queue.' });
  }

  const bar = state.busy && state.total ? progressBar(state.received / state.total, Math.min(40, cells - 2)) : null;

  return (
    <Frame title="First run" hints={hints}>
      <Line />
      {text.flatMap((t, i) => (t.text ? wrapLines(t.text, cells - 2) : ['']).map((line, j) => <Line key={`${i}-${j}`} segs={[' ', seg(line, { bold: t.bold, color: t.color })]} />))}
      <Line />
      {state.busy ? (
        <>
          <Line segs={[' ', seg(spinner, { color: colors.accent, bold: true }), ` ${installerReadout(state)}`]} />
          {bar ? <Line segs={[' ', seg(bar.full, { color: colors.accent }), seg(bar.empty, { dim: true })]} /> : null}
        </>
      ) : state.message && state.message.kind === 'error' ? (
        wrapLines(state.message.text, cells - 2, 3).map((line, i) => <Line key={i} segs={[' ', seg(line, { color: colors.bad, bold: true })]} />)
      ) : null}
    </Frame>
  );
}
