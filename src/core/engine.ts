// One object the desktop app and the terminal UI both drive: storage, tools, probing, queue.

import { EventEmitter } from 'node:events';
import fsp from 'node:fs/promises';
import {
  downloadFfmpeg,
  downloadYtDlp,
  resolveBinaries,
  resolveJsRuntime,
  runtimeArgs,
  updateYtDlp,
  type DownloadProgress,
  type UpdateResult,
} from './binaries';
import { DownloadManager } from './manager';
import { archivePath, dataDir as defaultDataDir } from './paths';
import { probe, type ProbeOptions, type RunContext } from './probe';
import { Store } from './store';
import type { BinaryStatus, HistoryEntry, Job, ProbeResult } from './types';

export interface EngineOptions {
  dataDir?: string;
  /** See ResolveOptions.hostNode. */
  hostNode?: { path: string; env?: Record<string, string> };
}

export interface EngineEvents {
  binaries: [status: BinaryStatus];
  history: [entries: HistoryEntry[]];
}

export class Engine extends EventEmitter<EngineEvents> {
  readonly dir: string;
  readonly store: Store;
  readonly manager: DownloadManager;
  binaries: BinaryStatus | null = null;

  constructor(private readonly opts: EngineOptions = {}) {
    super();
    this.dir = opts.dataDir ?? defaultDataDir();
    this.store = new Store(this.dir);
    this.manager = new DownloadManager(() => this.context(), archivePath(this.dir));
    this.manager.on('finished', (job) => void this.record(job));
    this.manager.on('changed', () => this.store.saveQueue(this.manager.unfinished()));
  }

  async init(): Promise<void> {
    await fsp.mkdir(this.dir, { recursive: true });
    await this.store.load();
    this.manager.setMaxConcurrent(this.store.settings.maxConcurrent);
    this.manager.restore(await this.store.loadQueue());
    await this.refreshBinaries();
  }

  /** What every yt-dlp invocation needs, or null while yt-dlp itself is missing. */
  context(): RunContext | null {
    const status = this.binaries;
    if (!status?.ytdlp.path) return null;
    const usesHostNode = !!this.opts.hostNode && status.jsRuntime.source === 'builtin';
    return {
      ytdlpPath: status.ytdlp.path,
      baseArgs: runtimeArgs(status),
      env: { ...process.env, ...(usesHostNode ? this.opts.hostNode?.env : undefined) },
    };
  }

  async refreshBinaries(): Promise<BinaryStatus> {
    const { ytdlpPath, ffmpegPath, jsRuntime, jsRuntimePath } = this.store.settings;
    this.binaries = await resolveBinaries({
      dataDir: this.dir,
      ytdlpPath,
      ffmpegPath,
      jsRuntime,
      jsRuntimePath,
      hostNode: this.opts.hostNode,
    });
    this.emit('binaries', this.binaries);
    // Jobs added while yt-dlp was missing can start now.
    this.manager.setMaxConcurrent(this.store.settings.maxConcurrent);
    return this.binaries;
  }

  /** Re-resolves only the JavaScript runtime: quick, for when just that setting changed. */
  async refreshJsRuntime(): Promise<BinaryStatus> {
    if (!this.binaries) return this.refreshBinaries();
    const { jsRuntime, jsRuntimePath } = this.store.settings;
    this.binaries = {
      ...this.binaries,
      jsRuntime: await resolveJsRuntime({ jsRuntime, jsRuntimePath, hostNode: this.opts.hostNode }),
    };
    this.emit('binaries', this.binaries);
    return this.binaries;
  }

  async installYtDlp(onProgress?: DownloadProgress): Promise<BinaryStatus> {
    await downloadYtDlp(this.dir, onProgress);
    return this.refreshBinaries();
  }

  async installFfmpeg(onProgress?: DownloadProgress): Promise<BinaryStatus> {
    await downloadFfmpeg(this.dir, onProgress);
    return this.refreshBinaries();
  }

  async updateYtDlp(onProgress?: DownloadProgress): Promise<UpdateResult & { status: BinaryStatus }> {
    const current = this.binaries ?? (await this.refreshBinaries());
    const result = await updateYtDlp(current, this.dir, onProgress);
    return { ...result, status: await this.refreshBinaries() };
  }

  probe(url: string, opts: ProbeOptions = {}): Promise<ProbeResult> {
    const ctx = this.context();
    if (!ctx) return Promise.reject(new Error('yt-dlp is not installed yet.'));
    return probe(ctx, url, { options: this.store.settings.defaults, ...opts });
  }

  private async record(job: Job): Promise<void> {
    if (job.status !== 'completed' || !job.files.length) return;
    let bytes = 0;
    for (const file of job.files) {
      bytes += await fsp.stat(file).then((s) => s.size, () => 0);
    }
    this.store.addHistory({
      id: job.id,
      url: job.url,
      title: job.title,
      thumbnail: job.thumbnail,
      uploader: job.uploader,
      duration: job.duration,
      summary: job.summary,
      presetName: job.presetName,
      playlistTitle: job.playlistTitle,
      filePath: job.filePath,
      files: job.files,
      bytes: bytes || undefined,
      mode: job.options.mode,
      finishedAt: job.finishedAt ?? Date.now(),
      options: job.options,
    });
    this.emit('history', this.store.listHistory());
  }

  /** Stops downloads and waits for pending saves. Call before the host exits. */
  async shutdown(): Promise<void> {
    this.manager.shutdown();
    this.store.saveQueue(this.manager.unfinished());
    await this.store.flush();
  }
}
