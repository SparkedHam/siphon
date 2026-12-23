// The download queue: runs up to N yt-dlp processes and tracks each job's progress.

import { spawn, type ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { EventEmitter } from 'node:events';
import fsp from 'node:fs/promises';
import path from 'node:path';
import readline from 'node:readline';
import { buildArgs, summarizeOptions } from './options';
import type { RunContext } from './probe';
import { friendlyError, MAX_ATTEMPTS, parseLine, phaseLabel, plumbingArgs, type LineEvent } from './progress';
import type { Job, JobProgress, NewJob } from './types';

const isWindows = process.platform === 'win32';
const LOG_LIMIT = 400;
const EMIT_INTERVAL_MS = 150;
const RETRY_DELAY_MS = 4000;

/** Failures that usually pass on their own: refused or dropped connections, server hiccups. */
const TRANSIENT = /HTTP Error (403|408|5\d\d)|timed out|Connection (reset|aborted|refused)|IncompleteRead|Temporary failure|Read timed out|EOF occurred|RemoteDisconnected/i;

interface Running {
  child: ChildProcess;
  intent: 'run' | 'cancel' | 'pause';
  streamIndex: number;
  currentFormat: string;
  /** Files yt-dlp said it is writing, so a cancel can clean up the partial pieces. */
  destinations: Set<string>;
  lastError?: string;
  skipped?: 'exists' | 'archive';
}

export interface ManagerEvents {
  update: [job: Job];
  removed: [id: string];
  finished: [job: Job];
  changed: [];
}

const emptyProgress = (): JobProgress => ({
  percent: null,
  downloadedBytes: 0,
  totalBytes: null,
  speed: null,
  eta: null,
  stream: 1,
  streamCount: 1,
});

function killTree(child: ChildProcess): void {
  if (child.pid == null || child.exitCode != null) return;
  if (isWindows) {
    spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' }).on('error', () => child.kill());
    return;
  }
  const pid = child.pid;
  // The child leads its own process group, so this also reaches the ffmpeg it started.
  try {
    process.kill(-pid, 'SIGINT');
  } catch {
    child.kill('SIGINT');
  }
  setTimeout(() => {
    if (child.exitCode == null && child.signalCode == null) {
      try {
        process.kill(-pid, 'SIGKILL');
      } catch {
        child.kill('SIGKILL');
      }
    }
  }, 4000).unref();
}

async function removePartials(destinations: Iterable<string>): Promise<void> {
  for (const dest of destinations) {
    const dir = path.dirname(dest);
    const base = path.basename(dest);
    let names: string[] = [];
    try {
      names = await fsp.readdir(dir);
    } catch {
      continue;
    }
    for (const name of names) {
      // Only yt-dlp's own scratch files: "<file>.part", "<file>.part-Frag12", "<file>.ytdl".
      if (name === `${base}.part` || name === `${base}.ytdl` || name.startsWith(`${base}.part-Frag`)) {
        await fsp.rm(path.join(dir, name), { force: true }).catch(() => undefined);
      }
    }
  }
}

export class DownloadManager extends EventEmitter<ManagerEvents> {
  private jobs = new Map<string, Job>();
  private order: string[] = [];
  private running = new Map<string, Running>();
  private logs = new Map<string, string[]>();
  /** Files yt-dlp reported writing, per job, kept across pauses so a later cancel can clean up. */
  private partials = new Map<string, Set<string>>();
  private dirty = new Set<string>();
  private timer: NodeJS.Timeout | null = null;
  private maxConcurrent = 3;
  /** Jobs waiting out a retry delay: id to the time they may start again. */
  private notBefore = new Map<string, number>();
  private stopping = false;

  constructor(
    private readonly context: () => RunContext | null,
    private readonly archiveFile: string,
  ) {
    super();
  }

  setMaxConcurrent(n: number): void {
    this.maxConcurrent = Math.min(8, Math.max(1, Math.round(n) || 1));
    this.pump();
  }

  list(): Job[] {
    return this.order.map((id) => this.jobs.get(id)).filter((j): j is Job => !!j);
  }

  get(id: string): Job | undefined {
    return this.jobs.get(id);
  }

  getLog(id: string): string[] {
    return this.logs.get(id) ?? [];
  }

  activeCount(): number {
    return this.list().filter((j) => j.status === 'running' || j.status === 'processing' || j.status === 'queued').length;
  }

  add(items: NewJob[]): Job[] {
    const added: Job[] = [];
    for (const item of items) {
      const job: Job = {
        ...item,
        id: randomUUID(),
        summary: item.summary ?? summarizeOptions(item.options),
        status: 'queued',
        progress: emptyProgress(),
        files: [],
        addedAt: Date.now(),
      };
      this.jobs.set(job.id, job);
      this.order.push(job.id);
      added.push(job);
      this.emit('update', job);
    }
    this.emit('changed');
    this.pump();
    return added;
  }

  /** Puts back jobs saved by a previous session. Nothing restarts without being asked. */
  restore(saved: Job[]): void {
    for (const job of saved) {
      if (!job?.id || !job.url || !job.options || this.jobs.has(job.id)) continue;
      const wasActive = job.status === 'running' || job.status === 'processing' || job.status === 'queued';
      this.jobs.set(job.id, {
        ...job,
        status: wasActive ? 'paused' : job.status,
        phase: undefined,
        progress: { ...emptyProgress(), ...job.progress, speed: null, eta: null },
        files: job.files ?? [],
      });
      this.order.push(job.id);
    }
  }

  /** Jobs worth remembering across a restart: everything that has not finished cleanly. */
  unfinished(): Job[] {
    return this.list().filter((j) => j.status !== 'completed' && j.status !== 'canceled');
  }

  cancel(id: string): void {
    const job = this.jobs.get(id);
    if (!job) return;
    const run = this.running.get(id);
    if (run) {
      run.intent = 'cancel';
      killTree(run.child);
    } else if (job.status === 'queued' || job.status === 'paused') {
      void removePartials(this.partials.get(id) ?? []);
      this.partials.delete(id);
      this.finish(job, 'canceled');
    }
  }

  pause(id: string): void {
    const job = this.jobs.get(id);
    if (!job) return;
    const run = this.running.get(id);
    if (run) {
      run.intent = 'pause';
      killTree(run.child);
    } else if (job.status === 'queued') {
      job.status = 'paused';
      this.touch(job, true);
      this.emit('changed');
    }
  }

  /** Resumes a paused job or retries a failed or canceled one. yt-dlp picks up its .part files. */
  resume(id: string): void {
    const job = this.jobs.get(id);
    if (!job || this.running.has(id)) return;
    if (job.status !== 'paused' && job.status !== 'error' && job.status !== 'canceled') return;
    job.status = 'queued';
    job.attempt = 1;
    this.notBefore.delete(id);
    job.error = undefined;
    job.note = undefined;
    job.phase = undefined;
    job.finishedAt = undefined;
    job.progress = { ...job.progress, speed: null, eta: null };
    this.touch(job, true);
    this.emit('changed');
    this.pump();
  }

  pauseAll(): void {
    for (const job of this.list()) if (job.status === 'queued' || this.running.has(job.id)) this.pause(job.id);
  }

  resumeAll(): void {
    for (const job of this.list()) if (job.status === 'paused') this.resume(job.id);
  }

  remove(id: string): void {
    const job = this.jobs.get(id);
    if (!job) return;
    const run = this.running.get(id);
    if (run) {
      run.intent = 'cancel';
      killTree(run.child);
    } else if (job.status !== 'completed') {
      void removePartials(this.partials.get(id) ?? []);
    }
    this.jobs.delete(id);
    this.logs.delete(id);
    if (!run) this.partials.delete(id);
    this.order = this.order.filter((x) => x !== id);
    this.emit('removed', id);
    this.emit('changed');
  }

  clearFinished(): void {
    for (const job of this.list()) {
      if (job.status === 'completed' || job.status === 'canceled') this.remove(job.id);
    }
  }

  /** Stops every process. Call before the host exits; running jobs become paused. */
  shutdown(): void {
    this.stopping = true;
    for (const [id, run] of this.running) {
      run.intent = 'pause';
      const job = this.jobs.get(id);
      if (job) job.status = 'paused';
      killTree(run.child);
    }
  }

  private pump(): void {
    const ctx = this.context();
    if (!ctx) return;
    for (const job of this.list()) {
      if (this.running.size >= this.maxConcurrent) break;
      if (job.status !== 'queued' || this.running.has(job.id)) continue;
      if ((this.notBefore.get(job.id) ?? 0) > Date.now()) continue;
      this.notBefore.delete(job.id);
      this.start(job, ctx);
    }
  }

  private start(job: Job, ctx: RunContext): void {
    const args = [
      ...ctx.baseArgs,
      ...plumbingArgs(),
      ...(isWindows ? ['--encoding', 'utf-8'] : []),
      ...buildArgs(job.options, { archivePath: this.archiveFile }),
      '--',
      job.url,
    ];
    const child = spawn(ctx.ytdlpPath, args, {
      env: { ...ctx.env, PYTHONIOENCODING: 'utf-8', PYTHONUNBUFFERED: '1' },
      windowsHide: true,
      detached: !isWindows,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const destinations = this.partials.get(job.id) ?? new Set<string>();
    this.partials.set(job.id, destinations);
    const run: Running = { child, intent: 'run', streamIndex: 0, currentFormat: '', destinations };
    this.running.set(job.id, run);

    job.status = 'running';
    job.attempt ??= 1;
    job.startedAt = Date.now();
    job.phase = 'Starting';
    job.error = undefined;
    job.files = [];
    job.filePath = undefined;
    const command = `$ yt-dlp ${buildArgs(job.options, { archivePath: this.archiveFile }).join(' ')} ${job.url}`;
    // Keep the earlier attempts in the log so a retried failure can still be read.
    const earlier = job.attempt > 1 ? (this.logs.get(job.id) ?? []) : [];
    this.logs.set(job.id, [...earlier, ...(earlier.length ? [`--- attempt ${job.attempt} ---`] : []), command]);
    this.touch(job, true);

    const onLine = (line: string) => {
      const event = parseLine(line);
      if (event) this.handle(job, run, event);
    };
    readline.createInterface({ input: child.stdout! }).on('line', onLine);
    readline.createInterface({ input: child.stderr! }).on('line', onLine);

    child.on('error', (error) => {
      run.lastError = error.message;
    });
    child.on('close', (code) => {
      this.running.delete(job.id);
      if (!this.jobs.has(job.id)) {
        void removePartials(run.destinations);
        this.partials.delete(job.id);
      } else if (run.intent === 'cancel') {
        void removePartials(run.destinations);
        this.partials.delete(job.id);
        this.finish(job, 'canceled');
      } else if (run.intent === 'pause') {
        job.status = 'paused';
        job.phase = undefined;
        job.progress = { ...job.progress, speed: null, eta: null };
        this.touch(job, true);
        this.emit('changed');
      } else if (code === 0) {
        this.partials.delete(job.id);
        if (!job.files.length && run.skipped) {
          job.note = run.skipped === 'archive' ? 'Skipped: already in your download archive' : 'Already downloaded';
        }
        this.finish(job, 'completed');
      } else if (job.files.length) {
        // The file made it to disk; a late step (subtitles, a sidecar) is what failed.
        job.note = run.lastError ? friendlyError(run.lastError) : undefined;
        this.finish(job, 'completed');
      } else if (!this.stopping && run.lastError && TRANSIENT.test(run.lastError) && (job.attempt ?? 1) < MAX_ATTEMPTS) {
        // Wait a moment and go again; yt-dlp resumes from the pieces already on disk.
        job.attempt = (job.attempt ?? 1) + 1;
        job.status = 'queued';
        job.phase = undefined;
        job.progress = { ...job.progress, speed: null, eta: null };
        this.notBefore.set(job.id, Date.now() + RETRY_DELAY_MS);
        setTimeout(() => this.pump(), RETRY_DELAY_MS + 50).unref();
        this.touch(job, true);
        this.emit('changed');
      } else {
        job.error = run.lastError ? friendlyError(run.lastError) : `yt-dlp exited with code ${code}`;
        this.finish(job, 'error');
      }
      this.pump();
    });
  }

  private handle(job: Job, run: Running, event: LineEvent): void {
    switch (event.type) {
      case 'download': {
        // Subtitle downloads report the combined id ("137+140"); they are not a media stream.
        if (event.formatId.includes('+')) return;
        if (event.formatId !== run.currentFormat) {
          if (run.currentFormat) run.streamIndex++;
          run.currentFormat = event.formatId;
        }
        const p = job.progress;
        let fraction: number | null = null;
        if (event.status === 'finished') fraction = 1;
        else if (event.total) fraction = event.downloaded / event.total;
        else if (event.fragmentCount) fraction = (event.fragmentIndex ?? 0) / event.fragmentCount;
        const streamCount = Math.max(p.streamCount, run.streamIndex + 1);
        let percent = fraction == null ? null : (run.streamIndex + Math.min(1, fraction)) / streamCount;
        if (percent != null && job.itemCount && job.itemCount > 1 && job.itemIndex) {
          percent = (job.itemIndex - 1 + percent) / job.itemCount;
        }
        job.progress = {
          percent: percent ?? p.percent,
          downloadedBytes: event.downloaded,
          totalBytes: event.total,
          speed: event.status === 'finished' ? null : event.speed,
          eta: event.status === 'finished' ? null : event.eta,
          stream: run.streamIndex + 1,
          streamCount,
        };
        job.status = 'running';
        job.phase = 'Downloading';
        this.touch(job);
        return;
      }
      case 'formats':
        run.streamIndex = 0;
        run.currentFormat = '';
        job.progress = { ...job.progress, streamCount: event.count, stream: 1 };
        this.touch(job);
        return;
      case 'postprocess':
        if (event.status === 'started') {
          job.status = 'processing';
          job.phase = phaseLabel(event.name);
          job.progress = { ...job.progress, speed: null, eta: null };
          this.touch(job, true);
        }
        return;
      case 'item':
        if (event.count && event.count > 1) {
          job.itemIndex = event.index ?? (job.itemIndex ?? 0) + 1;
          job.itemCount = event.count;
          job.currentItem = event.title;
        } else {
          if (!job.title) job.title = event.title;
          if (job.duration == null && event.duration != null) job.duration = event.duration;
        }
        run.streamIndex = 0;
        run.currentFormat = '';
        this.touch(job, true);
        return;
      case 'file':
        if (!job.files.includes(event.path)) job.files.push(event.path);
        job.filePath = event.path;
        this.touch(job);
        return;
      case 'skipped':
        run.skipped = event.reason;
        return;
      case 'log': {
        const destination = event.text.match(/^\[download\] Destination: (.+)$/);
        if (destination) run.destinations.add(path.resolve(destination[1]));
        if (event.level === 'error') run.lastError = event.text;
        else if (event.level === 'info' && job.status === 'running' && job.phase === 'Starting') {
          const step = event.text.match(/^\[([\w:+-]+)\] /);
          if (step && step[1] !== 'download' && step[1] !== 'info') job.phase = 'Reading page';
        }
        const log = this.logs.get(job.id);
        if (log) {
          log.push(event.level === 'info' ? event.text : `${event.level.toUpperCase()}: ${event.text}`);
          if (log.length > LOG_LIMIT) log.splice(0, log.length - LOG_LIMIT);
        }
        return;
      }
    }
  }

  private finish(job: Job, status: 'completed' | 'error' | 'canceled'): void {
    job.status = status;
    job.phase = undefined;
    job.finishedAt = Date.now();
    job.progress = { ...job.progress, speed: null, eta: null, percent: status === 'completed' ? 1 : job.progress.percent };
    this.touch(job, true);
    this.emit('finished', job);
    this.emit('changed');
  }

  /** Progress arrives many times a second; batch it unless the change is a state transition. */
  private touch(job: Job, immediate = false): void {
    if (immediate) {
      this.dirty.delete(job.id);
      this.emit('update', job);
      return;
    }
    this.dirty.add(job.id);
    if (this.timer) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      const ids = [...this.dirty];
      this.dirty.clear();
      for (const id of ids) {
        const j = this.jobs.get(id);
        if (j) this.emit('update', j);
      }
    }, EMIT_INTERVAL_MS);
  }
}
