import { app, BrowserWindow, clipboard, dialog, ipcMain, nativeTheme, Notification, shell } from 'electron';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { Engine } from '../core/engine';
import { extractUrls } from '../core/format';
import type { DownloadOptions, Job, NewJob, Settings } from '../core/types';
import type { InitialState, JobAction, ProbeRequest, QueueAction, Result, SiphonEvents, Tool, ToolResult } from '../shared/ipc';

const isMac = process.platform === 'darwin';

// The Electron binary doubles as a Node runtime for yt-dlp when the system has none.
const engine = new Engine({ hostNode: { path: process.execPath, env: { ELECTRON_RUN_AS_NODE: '1' } } });

let win: BrowserWindow | null = null;
let quitting = false;
const probes = new Map<string, AbortController>();

function send<K extends keyof SiphonEvents>(channel: K, payload: SiphonEvents[K]): void {
  if (win && !win.isDestroyed()) win.webContents.send(`siphon:${channel}`, payload);
}

function isHttpUrl(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  try {
    const { protocol } = new URL(value);
    return protocol === 'http:' || protocol === 'https:';
  } catch {
    return false;
  }
}

function createWindow(): void {
  win = new BrowserWindow({
    width: 1180,
    height: 800,
    minWidth: 860,
    minHeight: 600,
    show: false,
    title: 'Siphon',
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#141416' : '#f6f5f2',
    titleBarStyle: isMac ? 'hiddenInset' : 'default',
    trafficLightPosition: isMac ? { x: 18, y: 18 } : undefined,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(import.meta.dirname, '../preload/index.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  win.once('ready-to-show', () => win?.show());
  win.on('closed', () => {
    win = null;
  });

  // The window only ever shows our own page; links open in the real browser.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (isHttpUrl(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (event, url) => {
    if (url !== win?.webContents.getURL()) event.preventDefault();
  });

  if (process.env.ELECTRON_RENDERER_URL) void win.loadURL(process.env.ELECTRON_RENDERER_URL);
  else void win.loadFile(path.join(import.meta.dirname, '../renderer/index.html'));
}

function updateDockProgress(): void {
  if (!win || win.isDestroyed()) return;
  const active = engine.manager.list().filter((j) => j.status === 'running' || j.status === 'processing');
  if (!active.length) {
    win.setProgressBar(-1);
    return;
  }
  const known = active.filter((j) => j.progress.percent != null);
  if (!known.length) win.setProgressBar(2, { mode: 'indeterminate' });
  else win.setProgressBar(known.reduce((sum, j) => sum + (j.progress.percent ?? 0), 0) / known.length);
}

function notifyFinished(job: Job): void {
  if (!engine.store.settings.notifyOnComplete || !Notification.isSupported()) return;
  if (win?.isFocused()) return;
  if (job.status !== 'completed' && job.status !== 'error') return;
  const note = new Notification({
    title: job.status === 'completed' ? 'Download finished' : 'Download failed',
    body: job.status === 'completed' ? (job.title ?? job.url) : `${job.title ?? job.url}\n${job.error ?? ''}`.trim(),
    silent: job.status === 'completed',
  });
  note.on('click', () => {
    win?.show();
    win?.focus();
  });
  note.show();
}

// Clipboard watching: offer a copied link while the window is in front.
let clipboardTimer: NodeJS.Timeout | null = null;
let lastClipboard = '';

function syncClipboardWatch(): void {
  const wanted = engine.store.settings.clipboardWatch;
  if (wanted && !clipboardTimer) {
    // Whatever is on the clipboard when watching starts is old news.
    let primed = false;
    clipboardTimer = setInterval(() => {
      void clipboard.readText().then((raw) => {
        const text = raw.trim();
        if (!primed) {
          primed = true;
          lastClipboard = text;
          return;
        }
        if (!text || text === lastClipboard) return;
        lastClipboard = text;
        if (text.length < 2000 && !/\s/.test(text) && isHttpUrl(text)) send('clipboard:url', text);
      }, () => undefined);
    }, 1000);
  } else if (!wanted && clipboardTimer) {
    clearInterval(clipboardTimer);
    clipboardTimer = null;
  }
}

function applySettings(settings: Settings): void {
  nativeTheme.themeSource = settings.theme;
  engine.manager.setMaxConcurrent(settings.maxConcurrent);
  syncClipboardWatch();
}

function handle(name: string, fn: (...args: any[]) => unknown): void {
  ipcMain.handle(`siphon:${name}`, (event, ...args) => {
    // Only our own window may talk to the main process.
    if (!win || event.sender !== win.webContents) throw new Error('Forbidden');
    return fn(...args);
  });
}

async function runTool(work: () => Promise<{ ok: boolean; message: string }>): Promise<ToolResult> {
  try {
    const result = await work();
    return { ...result, binaries: engine.binaries! };
  } catch (error) {
    return { ok: false, message: (error as Error).message, binaries: await engine.refreshBinaries() };
  }
}

function registerIpc(): void {
  handle('getInitial', (): InitialState => ({
    settings: engine.store.settings,
    presets: engine.store.listPresets(),
    history: engine.store.listHistory(),
    jobs: engine.manager.list(),
    binaries: engine.binaries,
    platform: process.platform === 'darwin' || process.platform === 'win32' ? process.platform : 'linux',
    appVersion: app.getVersion(),
    dataDir: engine.dir,
  }));

  handle('probe', async (request: ProbeRequest): Promise<Result<unknown>> => {
    if (!isHttpUrl(request?.url)) return { ok: false, error: 'That does not look like a link. It should start with http:// or https://.' };
    const controller = new AbortController();
    probes.set(request.requestId, controller);
    try {
      const value = await engine.probe(request.url, {
        noPlaylist: request.noPlaylist,
        signal: controller.signal,
        ...(request.options ? { options: request.options } : {}),
      });
      return { ok: true, value };
    } catch (error) {
      return { ok: false, error: (error as Error).message };
    } finally {
      probes.delete(request.requestId);
    }
  });
  handle('cancelProbe', (requestId: string) => probes.get(requestId)?.abort());

  handle('addJobs', (jobs: NewJob[]) => engine.manager.add(jobs.filter((j) => isHttpUrl(j?.url) && j.options)));
  handle('jobAction', (action: JobAction, id: string) => {
    if (action === 'pause') engine.manager.pause(id);
    else if (action === 'resume') engine.manager.resume(id);
    else if (action === 'cancel') engine.manager.cancel(id);
    else if (action === 'remove') engine.manager.remove(id);
  });
  handle('queueAction', (action: QueueAction) => {
    if (action === 'pauseAll') engine.manager.pauseAll();
    else if (action === 'resumeAll') engine.manager.resumeAll();
    else if (action === 'clearFinished') engine.manager.clearFinished();
  });
  handle('getLog', (id: string) => engine.manager.getLog(id));

  handle('updateSettings', async (patch: Partial<Settings>) => {
    const pathsChanged = 'ytdlpPath' in patch || 'ffmpegPath' in patch;
    const runtimeChanged = 'jsRuntime' in patch || 'jsRuntimePath' in patch;
    const settings = engine.store.updateSettings(patch);
    applySettings(settings);
    // Wait for the new tool lookup (it reaches the page as a "binaries" event before this
    // call returns), so the page shows the result of the change it just made.
    if (pathsChanged) await engine.refreshBinaries();
    else if (runtimeChanged) await engine.refreshJsRuntime();
    // Another change may have landed while the lookup ran; answer with the latest.
    return engine.store.settings;
  });
  handle('savePreset', (input: { id?: string; name: string; options: Partial<DownloadOptions> }) => {
    engine.store.savePreset(input);
    return engine.store.listPresets();
  });
  handle('deletePreset', (id: string) => {
    engine.store.deletePreset(id);
    return engine.store.listPresets();
  });
  handle('removeHistory', (ids: string[]) => {
    engine.store.removeHistory(ids);
    return engine.store.listHistory();
  });
  handle('clearHistory', () => {
    engine.store.clearHistory();
    return engine.store.listHistory();
  });

  handle('chooseFolder', async (current?: string) => {
    const result = await dialog.showOpenDialog(win!, {
      title: 'Choose a download folder',
      defaultPath: current || undefined,
      properties: ['openDirectory', 'createDirectory'],
    });
    return result.canceled ? null : (result.filePaths[0] ?? null);
  });
  handle('chooseFile', async (title: string) => {
    const result = await dialog.showOpenDialog(win!, { title, properties: ['openFile'] });
    return result.canceled ? null : (result.filePaths[0] ?? null);
  });
  handle('openPath', async (target: string): Promise<Result<null>> => {
    const error = await shell.openPath(String(target));
    return error ? { ok: false, error } : { ok: true, value: null };
  });
  handle('showInFolder', (target: string) => shell.showItemInFolder(String(target)));
  handle('openExternal', (url: string) => {
    if (isHttpUrl(url)) return shell.openExternal(url);
  });
  handle('filesExist', (paths: string[]) =>
    Promise.all((paths ?? []).map((p) => fsp.access(String(p)).then(() => true, () => false))),
  );
  handle('readClipboard', () => clipboard.readText());
  handle('copyText', (text: string) => clipboard.writeText(String(text)));

  handle('refreshBinaries', () => engine.refreshBinaries());
  handle('installTool', (tool: Tool) =>
    runTool(async () => {
      const progress = (received: number, total: number | null) => send('tool:progress', { tool, received, total });
      if (tool === 'ytdlp') await engine.installYtDlp(progress);
      else await engine.installFfmpeg(progress);
      return { ok: true, message: tool === 'ytdlp' ? 'yt-dlp is installed.' : 'ffmpeg is installed.' };
    }),
  );
  handle('updateYtDlp', () =>
    runTool(() => engine.updateYtDlp((received, total) => send('tool:progress', { tool: 'ytdlp', received, total }))),
  );
}

function wireEngine(): void {
  engine.manager.on('update', (job) => {
    send('job:update', job);
    updateDockProgress();
  });
  engine.manager.on('removed', (id) => {
    send('job:removed', id);
    updateDockProgress();
  });
  engine.manager.on('finished', notifyFinished);
  engine.on('history', (entries) => send('history', entries));
  engine.on('binaries', (status) => send('binaries', status));
}

/** Links handed to the app from the command line: `Siphon https://...`. */
function urlsFromArgv(argv: string[]): string[] {
  return extractUrls(argv.filter((a) => /^https?:\/\//i.test(a)).join('\n'));
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', (_event, argv) => {
    if (!win) return;
    if (win.isMinimized()) win.restore();
    win.focus();
    const urls = urlsFromArgv(argv);
    if (urls.length) send('open:urls', urls);
  });

  void app.whenReady().then(async () => {
    await engine.init();
    applySettings(engine.store.settings);
    registerIpc();
    wireEngine();
    createWindow();

    const urls = urlsFromArgv(process.argv.slice(1));
    if (urls.length) win?.webContents.once('did-finish-load', () => send('open:urls', urls));

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  app.on('window-all-closed', () => {
    if (!isMac) app.quit();
  });

  // Stop yt-dlp cleanly and save the queue before the process goes away.
  app.on('before-quit', (event) => {
    if (quitting) return;
    event.preventDefault();
    quitting = true;
    if (clipboardTimer) clearInterval(clipboardTimer);
    void engine.shutdown().finally(() => app.quit());
  });
}
