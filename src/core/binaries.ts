// Finds yt-dlp, ffmpeg and a JavaScript runtime: an explicit path first, then the system,
// then a copy this app downloaded into its own data directory.

import { execFile } from 'node:child_process';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import zlib from 'node:zlib';
import { managedBinDir } from './paths';
import type { BinaryInfo, BinaryStatus, JsRuntimeChoice, JsRuntimeInfo, JsRuntimeName } from './types';

const isWindows = process.platform === 'win32';
const exe = (name: string) => (isWindows ? `${name}.exe` : name);

/** Desktop apps start with a bare PATH, so also look where package managers install things. */
function searchDirs(): string[] {
  const home = os.homedir();
  const fromEnv = (process.env.PATH || '').split(path.delimiter).filter(Boolean);
  const extra: string[] = [];
  if (process.platform === 'darwin') {
    extra.push('/opt/homebrew/bin', '/usr/local/bin', '/opt/local/bin', path.join(home, '.local', 'bin'), path.join(home, 'bin'), path.join(home, '.deno', 'bin'));
  } else if (isWindows) {
    const local = process.env.LOCALAPPDATA || path.join(home, 'AppData', 'Local');
    extra.push(
      path.join(local, 'Microsoft', 'WinGet', 'Links'),
      path.join(home, 'scoop', 'shims'),
      path.join(process.env.ProgramData || 'C:\\ProgramData', 'chocolatey', 'bin'),
      path.join(process.env.ProgramFiles || 'C:\\Program Files', 'nodejs'),
      path.join(home, '.deno', 'bin'),
    );
  } else {
    extra.push('/usr/local/bin', '/usr/bin', '/bin', '/snap/bin', '/home/linuxbrew/.linuxbrew/bin', path.join(home, '.local', 'bin'), path.join(home, 'bin'), path.join(home, '.deno', 'bin'));
  }
  return [...new Set([...fromEnv, ...extra])];
}

async function isExecutable(file: string): Promise<boolean> {
  try {
    const stat = await fsp.stat(file);
    if (!stat.isFile()) return false;
    if (isWindows) return true;
    await fsp.access(file, fs.constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

/** Looks a program up on the system, ignoring this app's own managed copies. */
export async function findOnSystem(name: string): Promise<string | null> {
  // Only real executables: Node refuses to spawn .cmd/.bat shims without a shell.
  const names = isWindows ? [`${name}.exe`] : [name];
  for (const dir of searchDirs()) {
    for (const candidate of names) {
      const full = path.join(dir, candidate);
      if (await isExecutable(full)) return full;
    }
  }
  return null;
}

function run(file: string, args: string[], timeoutMs = 20000, env?: NodeJS.ProcessEnv): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(file, args, { timeout: timeoutMs, windowsHide: true, env: env ?? process.env }, (error, stdout, stderr) => {
      if (error) reject(new Error((stderr || error.message).trim()));
      else resolve(String(stdout));
    });
  });
}

async function ytdlpVersion(file: string): Promise<string | null> {
  try {
    return (await run(file, ['--version'], 45000)).trim().split(/\r?\n/)[0] || null;
  } catch {
    return null;
  }
}

async function ffmpegVersion(file: string): Promise<string | null> {
  try {
    const first = (await run(file, ['-version'])).split(/\r?\n/)[0] ?? '';
    return first.match(/ffmpeg version (\S+)/)?.[1] ?? (first.trim() || null);
  } catch {
    return null;
  }
}

export interface ResolveOptions {
  dataDir: string;
  /** Explicit paths from settings. Empty means automatic. */
  ytdlpPath?: string;
  ffmpegPath?: string;
  /** Which JavaScript runtime to use; "auto" when omitted. */
  jsRuntime?: JsRuntimeChoice;
  jsRuntimePath?: string;
  /**
   * A Node-compatible binary the host can vouch for (Node itself for the terminal UI, the
   * Electron binary for the desktop app). Used when the system has neither deno nor node.
   */
  hostNode?: { path: string; env?: Record<string, string> };
}

async function resolveOne(
  name: string,
  custom: string | undefined,
  dataDirPath: string,
  version: (file: string) => Promise<string | null>,
): Promise<BinaryInfo> {
  if (custom?.trim()) {
    const file = custom.trim();
    if (await isExecutable(file)) return { path: file, source: 'custom', version: await version(file) };
  }
  const system = await findOnSystem(name);
  if (system) {
    const v = await version(system);
    // A broken install (wrong architecture, missing Python) should not block the managed copy.
    if (v) return { path: system, source: 'system', version: v };
  }
  const managed = path.join(managedBinDir(dataDirPath), exe(name));
  if (await isExecutable(managed)) return { path: managed, source: 'managed', version: await version(managed) };
  return { path: null, source: null, version: null };
}

/** Program names to look for, per runtime. QuickJS ships as "qjs". */
const RUNTIME_PROGRAMS: Record<JsRuntimeName, string[]> = {
  deno: ['deno'],
  node: ['node'],
  bun: ['bun'],
  quickjs: ['qjs', 'quickjs'],
};

/** Order used by "auto": yt-dlp's own priority, with the built-in Node ahead of the slower options. */
const AUTO_ORDER: (JsRuntimeName | 'builtin')[] = ['deno', 'node', 'builtin', 'quickjs', 'bun'];

async function runtimeVersion(file: string, env?: Record<string, string>): Promise<string | null> {
  try {
    const out = await run(file, ['--version'], 10000, { ...process.env, ...env });
    return out.match(/\d+\.\d+(\.\d+)?/)?.[0] ?? null;
  } catch {
    return null;
  }
}

export async function resolveJsRuntime(opts: Pick<ResolveOptions, 'jsRuntime' | 'jsRuntimePath' | 'hostNode'>): Promise<JsRuntimeInfo> {
  const requested: JsRuntimeChoice = opts.jsRuntime ?? 'auto';
  const available: JsRuntimeInfo['available'] = {};
  await Promise.all(
    (Object.keys(RUNTIME_PROGRAMS) as JsRuntimeName[]).map(async (name) => {
      for (const program of RUNTIME_PROGRAMS[name]) {
        const found = await findOnSystem(program);
        if (found) {
          available[name] = found;
          break;
        }
      }
    }),
  );
  if (opts.hostNode) available.builtin = opts.hostNode.path;

  const describe = async (
    name: JsRuntimeName | 'builtin',
    file: string,
    source: JsRuntimeInfo['source'],
    fellBack: boolean,
  ): Promise<JsRuntimeInfo> => ({
    kind: name === 'builtin' ? 'node' : name,
    path: file,
    source,
    version: await runtimeVersion(file, name === 'builtin' ? opts.hostNode?.env : undefined),
    requested,
    fellBack,
    available,
  });

  if (requested === 'none') return { kind: 'none', path: null, source: null, version: null, requested, fellBack: false, available };

  if (requested !== 'auto') {
    if (requested !== 'builtin') {
      const custom = opts.jsRuntimePath?.trim();
      if (custom && (await isExecutable(custom))) return describe(requested, custom, 'custom', false);
    }
    const found = available[requested];
    if (found) return describe(requested, found, requested === 'builtin' ? 'builtin' : 'system', false);
  }

  for (const name of AUTO_ORDER) {
    const found = available[name];
    if (found) return describe(name, found, name === 'builtin' ? 'builtin' : 'system', requested !== 'auto');
  }
  return { kind: 'none', path: null, source: null, version: null, requested, fellBack: requested !== 'auto', available };
}

export async function resolveBinaries(opts: ResolveOptions): Promise<BinaryStatus> {
  const [ytdlp, ffmpeg, jsRuntime] = await Promise.all([
    resolveOne('yt-dlp', opts.ytdlpPath, opts.dataDir, ytdlpVersion),
    resolveOne('ffmpeg', opts.ffmpegPath, opts.dataDir, ffmpegVersion),
    resolveJsRuntime(opts),
  ]);
  return { ytdlp, ffmpeg, jsRuntime };
}

/** Arguments that point yt-dlp at the tools we resolved, since it may not share our PATH. */
export function runtimeArgs(status: BinaryStatus): string[] {
  const args: string[] = [];
  if (status.ffmpeg.path) args.push('--ffmpeg-location', status.ffmpeg.path);
  // Clear yt-dlp's default (deno only) first, so exactly the runtime shown in Settings is used.
  args.push('--no-js-runtimes');
  const { kind, path: file } = status.jsRuntime;
  if (kind !== 'none' && file) args.push('--js-runtimes', `${kind}:${file}`);
  return args;
}

export type DownloadProgress = (received: number, total: number | null) => void;

async function downloadTo(url: string, dest: string, onProgress?: DownloadProgress, gunzip = false): Promise<void> {
  const response = await fetch(url, { redirect: 'follow', headers: { 'User-Agent': 'siphon' } });
  if (!response.ok || !response.body) throw new Error(`Download failed (${response.status}) for ${url}`);
  const total = Number(response.headers.get('content-length')) || null;
  let received = 0;
  const counter = new Transform({
    transform(chunk: Buffer, _encoding, callback) {
      received += chunk.length;
      onProgress?.(received, total);
      callback(null, chunk);
    },
  });
  await fsp.mkdir(path.dirname(dest), { recursive: true });
  const partial = `${dest}.part`;
  const source = Readable.fromWeb(response.body as Parameters<typeof Readable.fromWeb>[0]);
  try {
    if (gunzip) await pipeline(source, counter, zlib.createGunzip(), fs.createWriteStream(partial));
    else await pipeline(source, counter, fs.createWriteStream(partial));
    if (!isWindows) await fsp.chmod(partial, 0o755);
    // Windows cannot replace a file in place, so clear the old copy first.
    await fsp.rm(dest, { force: true });
    await fsp.rename(partial, dest);
  } catch (error) {
    await fsp.rm(partial, { force: true });
    throw error;
  }
}

function ytdlpAsset(): string {
  const arch = process.arch;
  if (isWindows) return arch === 'arm64' ? 'yt-dlp_arm64.exe' : arch === 'ia32' ? 'yt-dlp_x86.exe' : 'yt-dlp.exe';
  if (process.platform === 'darwin') return 'yt-dlp_macos';
  if (arch === 'arm64') return 'yt-dlp_linux_aarch64';
  if (arch === 'x64') return 'yt-dlp_linux';
  // The zipapp runs anywhere Python 3 does.
  return 'yt-dlp';
}

/** Downloads the latest official yt-dlp build into the managed bin directory. */
export async function downloadYtDlp(dataDirPath: string, onProgress?: DownloadProgress): Promise<string> {
  const dest = path.join(managedBinDir(dataDirPath), exe('yt-dlp'));
  await downloadTo(`https://github.com/yt-dlp/yt-dlp/releases/latest/download/${ytdlpAsset()}`, dest, onProgress);
  return dest;
}

const FFMPEG_RELEASE = 'b6.1.1';

function ffmpegAssetSuffix(): string {
  const platform = isWindows ? 'win32' : process.platform === 'darwin' ? 'darwin' : 'linux';
  let arch: string = process.arch;
  // No native Windows-on-ARM build is published; the x64 one runs under emulation.
  if (platform === 'win32') arch = 'x64';
  if (platform === 'darwin' && arch !== 'arm64') arch = 'x64';
  if (platform === 'linux' && !['x64', 'arm64', 'ia32', 'arm'].includes(arch)) {
    throw new Error(`No prebuilt ffmpeg for linux/${arch}. Install ffmpeg with your package manager.`);
  }
  return `${platform}-${arch}`;
}

/** Downloads static ffmpeg and ffprobe builds (one gzipped binary each, so nothing to unpack). */
export async function downloadFfmpeg(dataDirPath: string, onProgress?: DownloadProgress): Promise<string> {
  const suffix = ffmpegAssetSuffix();
  const base = `https://github.com/eugeneware/ffmpeg-static/releases/download/${FFMPEG_RELEASE}`;
  const dir = managedBinDir(dataDirPath);
  const ffmpeg = path.join(dir, exe('ffmpeg'));
  await downloadTo(`${base}/ffmpeg-${suffix}.gz`, ffmpeg, onProgress, true);
  // ffprobe is optional for yt-dlp; do not fail the whole setup over it.
  await downloadTo(`${base}/ffprobe-${suffix}.gz`, path.join(dir, exe('ffprobe')), undefined, true).catch(() => undefined);
  return ffmpeg;
}

export interface UpdateResult {
  ok: boolean;
  message: string;
}

/** Updates yt-dlp: re-downloads a managed copy, or asks a system copy to update itself. */
export async function updateYtDlp(status: BinaryStatus, dataDirPath: string, onProgress?: DownloadProgress): Promise<UpdateResult> {
  const { ytdlp } = status;
  if (!ytdlp.path || ytdlp.source === 'managed') {
    await downloadYtDlp(dataDirPath, onProgress);
    return { ok: true, message: 'Downloaded the latest yt-dlp.' };
  }
  try {
    const out = await run(ytdlp.path, ['-U'], 120000);
    const lines = out.trim().split(/\r?\n/).filter(Boolean);
    return { ok: true, message: lines[lines.length - 1] ?? 'yt-dlp is up to date.' };
  } catch (error) {
    // Package-manager installs refuse to self-update and say how to update instead.
    const text = (error as Error).message.split(/\r?\n/).filter(Boolean);
    return { ok: false, message: text[text.length - 1] ?? 'yt-dlp could not update itself.' };
  }
}
