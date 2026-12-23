// Finds yt-dlp, ffmpeg and a JavaScript runtime: an explicit path first, then the system,
// then a copy this app downloaded into its own data directory.

import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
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

/** A download whose bytes are not the ones its publisher listed. Nothing is installed when this is thrown. */
export class ChecksumError extends Error {
  constructor(what: string) {
    super(`The ${what} download did not match its expected checksum, so it was not installed`);
    this.name = 'ChecksumError';
  }
}

export interface VerifiedDownload {
  url: string;
  dest: string;
  /** Expected SHA-256 of the bytes as downloaded (before any unpacking), in hex. */
  sha256: string;
  /** Used in error messages: "yt-dlp", "ffmpeg". */
  label: string;
  gunzip?: boolean;
  onProgress?: DownloadProgress;
}

/**
 * Downloads a file and installs it only if its SHA-256 matches. The file lands next to `dest` first,
 * so a failed or mismatched download never replaces a copy that already works.
 */
export async function downloadVerified({ url, dest, sha256, label, gunzip = false, onProgress }: VerifiedDownload): Promise<void> {
  const response = await fetch(url, { redirect: 'follow', headers: { 'User-Agent': 'siphon' } });
  if (!response.ok || !response.body) throw new Error(`Download failed (${response.status}) for ${url}`);
  const total = Number(response.headers.get('content-length')) || null;
  let received = 0;
  const hash = createHash('sha256');
  const counter = new Transform({
    transform(chunk: Buffer, _encoding, callback) {
      received += chunk.length;
      hash.update(chunk);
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
    if (hash.digest('hex') !== sha256.toLowerCase()) throw new ChecksumError(label);
    if (!isWindows) await fsp.chmod(partial, 0o755);
    // Windows cannot replace a file in place, so clear the old copy first.
    await fsp.rm(dest, { force: true });
    await fsp.rename(partial, dest);
  } catch (error) {
    await fsp.rm(partial, { force: true });
    throw error;
  }
}

/** Reads a `sha256sum`-style list ("<hex>  <file name>" per line) into file name -> hex. */
export function parseChecksums(text: string): Map<string, string> {
  const sums = new Map<string, string>();
  for (const line of text.split(/\r?\n/)) {
    const match = /^([0-9a-fA-F]{64})\s+\*?(\S.*)$/.exec(line.trim());
    if (match) sums.set(match[2].trim(), match[1].toLowerCase());
  }
  return sums;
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

const YTDLP_RELEASES = 'https://github.com/yt-dlp/yt-dlp/releases';

/** The newest release's tag. Pinning it keeps the binary and its checksum list from two different releases. */
async function latestYtDlpTag(): Promise<string> {
  const response = await fetch(`${YTDLP_RELEASES}/latest`, { method: 'HEAD', redirect: 'follow', headers: { 'User-Agent': 'siphon' } });
  const tag = /\/releases\/tag\/([\w.-]+)$/.exec(response.url)?.[1];
  if (!response.ok || !tag) throw new Error(`Could not find the latest yt-dlp release (${response.status})`);
  return tag;
}

/**
 * Downloads the latest official yt-dlp build into the managed bin directory, checked against the
 * SHA2-256SUMS file published with that release (the same list yt-dlp's own updater uses).
 */
export async function downloadYtDlp(dataDirPath: string, onProgress?: DownloadProgress): Promise<string> {
  const dest = path.join(managedBinDir(dataDirPath), exe('yt-dlp'));
  const asset = ytdlpAsset();
  const base = `${YTDLP_RELEASES}/download/${await latestYtDlpTag()}`;
  const list = await fetch(`${base}/SHA2-256SUMS`, { redirect: 'follow', headers: { 'User-Agent': 'siphon' } });
  if (!list.ok) throw new Error(`Could not get the yt-dlp checksum list (${list.status}), so nothing was installed`);
  const sha256 = parseChecksums(await list.text()).get(asset);
  if (!sha256) throw new Error(`The yt-dlp checksum list has no entry for ${asset}, so nothing was installed`);
  await downloadVerified({ url: `${base}/${asset}`, dest, sha256, label: 'yt-dlp', onProgress });
  return dest;
}

const FFMPEG_RELEASE = 'b6.1.1';

/**
 * SHA-256 of each gzipped file in that release, as GitHub reports them. The release's files have been
 * replaced before, so these pin the exact bytes: change them only together with FFMPEG_RELEASE.
 */
export const FFMPEG_SHA256: Record<string, { ffmpeg: string; ffprobe: string }> = {
  'darwin-arm64': {
    ffmpeg: '8923876afa8db5585022d7860ec7e589af192f441c56793971276d450ed3bbfa',
    ffprobe: 'd986a8ec7b030899fe66a8a288ed809a3543338705a3ce178cfb85869c5d80be',
  },
  'darwin-x64': {
    ffmpeg: '929b375c1182d956c51f7ac25e0b2b0411fb01f6f407aa15c9758efeb4242106',
    ffprobe: 'd4da574d6e2e197bd259b47d69cf262df9e312af24ad960444f6d806d3d4c186',
  },
  'linux-arm': {
    ffmpeg: '64b115a12f0ab77c277e3c418aae8b40ef881e75e746a0e2d066a206b9bc5172',
    ffprobe: '2471169c19fea00018413eebf188703c19ae5ab614477465146d4cdc7458b55d',
  },
  'linux-arm64': {
    ffmpeg: '754a678672298bc68156adff58aa7385a592c2b30b1d0ae8750c45c915c4bac0',
    ffprobe: '2ab6aba60ee84412dff9188720703376cb4e7aaf7e0b5e43aa8249f2acae5bf8',
  },
  'linux-ia32': {
    ffmpeg: '169b27c078a8ecedb814cac67afccf15a9868d63e9d74ef86088adefaa500d00',
    ffprobe: 'a75c55bcaad1b0e79f2201d82b9cc43903d950857615f91baaea5ce92d756e63',
  },
  'linux-x64': {
    ffmpeg: 'bfe8a8fc511530457b528c48d77b5737527b504a3797a9bc4866aeca69c2dffa',
    ffprobe: '25d9b6ccb05e3d9de9e04e31e2506d8dd7f9f0418981965ac6df12e8d3afd067',
  },
  'win32-x64': {
    ffmpeg: '8883a3dffbd0a16cf4ef95206ea05283f78908dbfb118f73c83f4951dcc06d77',
    ffprobe: 'f309e6223ad89d2fe54bccd420a7709b66fd27540674e92309578ed491a43c8d',
  },
};

/** Which prebuilt ffmpeg fits a system, as "<platform>-<arch>". */
export function ffmpegAssetSuffix(platformName: string = process.platform, archName: string = process.arch): string {
  const platform = platformName === 'win32' ? 'win32' : platformName === 'darwin' ? 'darwin' : 'linux';
  let arch = archName;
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
  const sums = FFMPEG_SHA256[suffix];
  if (!sums) throw new Error(`No checksum is known for the ${suffix} ffmpeg build, so nothing was installed`);
  const base = `https://github.com/eugeneware/ffmpeg-static/releases/download/${FFMPEG_RELEASE}`;
  const dir = managedBinDir(dataDirPath);
  const ffmpeg = path.join(dir, exe('ffmpeg'));
  await downloadVerified({ url: `${base}/ffmpeg-${suffix}.gz`, dest: ffmpeg, sha256: sums.ffmpeg, label: 'ffmpeg', gunzip: true, onProgress });
  // ffprobe is optional for yt-dlp, so a failed download does not fail the setup. A wrong checksum does.
  await downloadVerified({
    url: `${base}/ffprobe-${suffix}.gz`,
    dest: path.join(dir, exe('ffprobe')),
    sha256: sums.ffprobe,
    label: 'ffprobe',
    gunzip: true,
  }).catch((error: unknown) => {
    if (error instanceof ChecksumError) throw error;
  });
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
