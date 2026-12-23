// Runs the tool downloads (yt-dlp, ffmpeg, yt-dlp update) and reports progress for a readout.

import { useCallback, useRef, useState } from 'react';
import type { Engine } from '../../core/engine';
import { formatBytes, formatPercent } from '../../core/format';
import type { NoticeKind } from '../context';

export type InstallTask = 'ytdlp' | 'ffmpeg' | 'update' | 'check';

export interface InstallerState {
  busy: InstallTask | null;
  received: number;
  total: number | null;
  message: { text: string; kind: NoticeKind } | null;
}

const idle: InstallerState = { busy: null, received: 0, total: null, message: null };

const LABELS: Record<InstallTask, string> = {
  ytdlp: 'Downloading yt-dlp',
  ffmpeg: 'Downloading ffmpeg',
  update: 'Updating yt-dlp',
  check: 'Checking tools',
};

export function installerReadout(state: InstallerState): string {
  if (!state.busy) return '';
  const label = LABELS[state.busy];
  if (!state.received) return `${label}...`;
  if (!state.total) return `${label}: ${formatBytes(state.received)}`;
  return `${label}: ${formatBytes(state.received)} of ${formatBytes(state.total)} (${formatPercent(state.received / state.total)})`;
}

export function useInstaller(engine: Engine) {
  const [state, setState] = useState<InstallerState>(idle);
  const busy = useRef(false);
  const lastPaint = useRef(0);

  const run = useCallback(
    async (task: InstallTask): Promise<boolean> => {
      if (busy.current) return false;
      busy.current = true;
      setState({ busy: task, received: 0, total: null, message: null });
      const onProgress = (received: number, total: number | null) => {
        const now = Date.now();
        if (now - lastPaint.current < 100 && received !== total) return;
        lastPaint.current = now;
        setState((s) => ({ ...s, received, total }));
      };
      try {
        let message: InstallerState['message'];
        if (task === 'ytdlp') {
          const status = await engine.installYtDlp(onProgress);
          message = status.ytdlp.path
            ? { text: `yt-dlp ${status.ytdlp.version ?? ''} is ready.`, kind: 'ok' }
            : { text: 'yt-dlp was downloaded but would not run. Install it with your package manager instead.', kind: 'error' };
        } else if (task === 'ffmpeg') {
          const status = await engine.installFfmpeg(onProgress);
          message = status.ffmpeg.path
            ? { text: `ffmpeg ${status.ffmpeg.version ?? ''} is ready.`, kind: 'ok' }
            : { text: 'ffmpeg was downloaded but would not run. Install it with your package manager instead.', kind: 'error' };
        } else if (task === 'update') {
          const result = await engine.updateYtDlp(onProgress);
          // yt-dlp's own wording, minus its "ERROR:" tag: a package-manager copy declining is not a failure.
          const said = result.message.replace(/^(ERROR|WARNING):\s*/i, '');
          message = result.ok ? { text: said, kind: 'ok' } : { text: `yt-dlp did not update itself. It says: ${said}`, kind: 'warn' };
        } else {
          await engine.refreshBinaries();
          message = { text: 'Checked again.', kind: 'info' };
        }
        setState({ ...idle, message });
        return message.kind !== 'error';
      } catch (error) {
        const text = (error as Error).message || 'unknown error';
        setState({ ...idle, message: { text: `${LABELS[task]} failed: ${text}. Check your connection and try again.`, kind: 'error' } });
        return false;
      } finally {
        busy.current = false;
      }
    },
    [engine],
  );

  return { state, run };
}
