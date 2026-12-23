import { createHash } from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ChecksumError, downloadVerified, FFMPEG_SHA256, ffmpegAssetSuffix, parseChecksums } from '../src/core/binaries';

const sha256 = (data: Buffer) => createHash('sha256').update(data).digest('hex');

const plain = Buffer.from('#!/bin/sh\necho a tool\n');
const gzipped = zlib.gzipSync(Buffer.from('the unpacked tool'));

let server: http.Server;
let base: string;
let dir: string;

beforeAll(async () => {
  server = http.createServer((request, response) => {
    if (request.url === '/tool') response.end(plain);
    else if (request.url === '/tool.gz') response.end(gzipped);
    else response.writeHead(404).end();
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'siphon-download-'));
});

afterAll(async () => {
  await new Promise((resolve) => server.close(resolve));
  fs.rmSync(dir, { recursive: true, force: true });
});

describe('downloadVerified', () => {
  it('installs a file whose checksum matches', async () => {
    const dest = path.join(dir, 'ok', 'tool');
    await downloadVerified({ url: `${base}/tool`, dest, sha256: sha256(plain).toUpperCase(), label: 'tool' });
    expect(fs.readFileSync(dest)).toEqual(plain);
    expect(fs.existsSync(`${dest}.part`)).toBe(false);
    if (process.platform !== 'win32') expect(fs.statSync(dest).mode & 0o111).not.toBe(0);
  });

  it('checks the bytes as downloaded, then unpacks them', async () => {
    const dest = path.join(dir, 'gz', 'tool');
    await downloadVerified({ url: `${base}/tool.gz`, dest, sha256: sha256(gzipped), label: 'tool', gunzip: true });
    expect(fs.readFileSync(dest, 'utf8')).toBe('the unpacked tool');
  });

  it('refuses a file whose checksum differs and keeps the copy that was there', async () => {
    const dest = path.join(dir, 'bad', 'tool');
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, 'the working copy');
    const attempt = downloadVerified({ url: `${base}/tool`, dest, sha256: sha256(Buffer.from('something else')), label: 'yt-dlp' });
    await expect(attempt).rejects.toBeInstanceOf(ChecksumError);
    await expect(attempt).rejects.toThrow('The yt-dlp download did not match its expected checksum');
    expect(fs.readFileSync(dest, 'utf8')).toBe('the working copy');
    expect(fs.existsSync(`${dest}.part`)).toBe(false);
  });

  it('installs nothing when the checksum differs and no copy exists', async () => {
    const dest = path.join(dir, 'none', 'tool');
    await expect(downloadVerified({ url: `${base}/tool.gz`, dest, sha256: sha256(plain), label: 'ffmpeg', gunzip: true })).rejects.toBeInstanceOf(ChecksumError);
    expect(fs.readdirSync(path.dirname(dest))).toEqual([]);
  });

  it('reports a missing file as a failed download, not a checksum problem', async () => {
    const attempt = downloadVerified({ url: `${base}/missing`, dest: path.join(dir, 'missing', 'tool'), sha256: sha256(plain), label: 'tool' });
    await expect(attempt).rejects.toThrow('Download failed (404)');
    await expect(attempt).rejects.not.toBeInstanceOf(ChecksumError);
  });
});

describe('parseChecksums', () => {
  const a = 'a'.repeat(64);
  const b = 'B'.repeat(64);

  it('reads sha256sum output, including binary-mode markers and Windows line endings', () => {
    const sums = parseChecksums(`${a}  yt-dlp\r\n${b} *yt-dlp.exe\r\n\r\n`);
    expect(sums.get('yt-dlp')).toBe(a);
    expect(sums.get('yt-dlp.exe')).toBe(b.toLowerCase());
    expect(sums.size).toBe(2);
  });

  it('ignores lines that are not a checksum', () => {
    expect(parseChecksums(`<html>Not Found</html>\nabc123  yt-dlp\n${a}\n`).size).toBe(0);
  });

  it('does not mistake one asset for another with a longer name', () => {
    const sums = parseChecksums(`${a}  yt-dlp_macos\n${b}  yt-dlp_macos.zip\n`);
    expect(sums.get('yt-dlp_macos')).toBe(a);
    expect(sums.get('yt-dlp')).toBeUndefined();
  });
});

describe('pinned ffmpeg checksums', () => {
  const systems: [string, string][] = [
    ['darwin', 'arm64'], ['darwin', 'x64'],
    ['win32', 'x64'], ['win32', 'arm64'], ['win32', 'ia32'],
    ['linux', 'x64'], ['linux', 'arm64'], ['linux', 'ia32'], ['linux', 'arm'],
  ];

  it.each(systems)('has ffmpeg and ffprobe checksums for %s %s', (platform, arch) => {
    const sums = FFMPEG_SHA256[ffmpegAssetSuffix(platform, arch)];
    expect(sums?.ffmpeg).toMatch(/^[0-9a-f]{64}$/);
    expect(sums?.ffprobe).toMatch(/^[0-9a-f]{64}$/);
  });

  it('never uses one checksum for two files', () => {
    const all = Object.values(FFMPEG_SHA256).flatMap((sums) => [sums.ffmpeg, sums.ffprobe]);
    expect(new Set(all).size).toBe(all.length);
  });

  it('refuses a system with no prebuilt ffmpeg rather than guessing', () => {
    expect(() => ffmpegAssetSuffix('linux', 'riscv64')).toThrow('No prebuilt ffmpeg');
  });
});
