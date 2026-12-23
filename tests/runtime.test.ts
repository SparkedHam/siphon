import { describe, expect, it } from 'vitest';
import { resolveJsRuntime, runtimeArgs } from '../src/core/binaries';
import type { BinaryStatus, JsRuntimeInfo } from '../src/core/types';

const host = { path: process.execPath, env: { EXAMPLE: '1' } };
const none = { path: null, source: null, version: null };

function status(jsRuntime: Partial<JsRuntimeInfo>, ffmpeg: string | null = '/bin/ffmpeg'): BinaryStatus {
  return {
    ytdlp: { path: '/bin/yt-dlp', source: 'system', version: '1' },
    ffmpeg: ffmpeg ? { path: ffmpeg, source: 'system', version: '1' } : none,
    jsRuntime: { kind: 'none', path: null, source: null, version: null, requested: 'auto', fellBack: false, available: {}, ...jsRuntime },
  };
}

describe('runtimeArgs', () => {
  it('enables exactly the chosen runtime', () => {
    expect(runtimeArgs(status({ kind: 'bun', path: '/opt/bun' }))).toEqual(['--ffmpeg-location', '/bin/ffmpeg', '--no-js-runtimes', '--js-runtimes', 'bun:/opt/bun']);
    expect(runtimeArgs(status({ kind: 'quickjs', path: '/usr/bin/qjs' }, null))).toEqual(['--no-js-runtimes', '--js-runtimes', 'quickjs:/usr/bin/qjs']);
  });

  it('turns every runtime off for "none"', () => {
    expect(runtimeArgs(status({ kind: 'none' }, null))).toEqual(['--no-js-runtimes']);
  });
});

describe('resolveJsRuntime', () => {
  it('uses the built-in Node when asked', async () => {
    const r = await resolveJsRuntime({ jsRuntime: 'builtin', hostNode: host });
    expect(r).toMatchObject({ kind: 'node', path: process.execPath, source: 'builtin', requested: 'builtin', fellBack: false });
    expect(r.version).toBe(process.versions.node);
    expect(r.available.builtin).toBe(process.execPath);
  });

  it('respects "none"', async () => {
    const r = await resolveJsRuntime({ jsRuntime: 'none', hostNode: host });
    expect(r).toMatchObject({ kind: 'none', path: null, requested: 'none', fellBack: false });
  });

  it('takes an explicit path for the chosen runtime', async () => {
    const r = await resolveJsRuntime({ jsRuntime: 'bun', jsRuntimePath: process.execPath, hostNode: host });
    expect(r).toMatchObject({ kind: 'bun', path: process.execPath, source: 'custom', fellBack: false });
  });

  it('falls back to the automatic pick, and says so, when the path is wrong and nothing is installed', async () => {
    const r = await resolveJsRuntime({ jsRuntime: 'quickjs', jsRuntimePath: '/definitely/not/here/qjs', hostNode: host });
    if (r.available.quickjs) return; // QuickJS really is installed here; nothing to fall back from.
    expect(r.fellBack).toBe(true);
    expect(r.kind).not.toBe('quickjs');
    expect(r.kind).not.toBe('none');
  });

  it('always finds something on automatic when the host offers its own Node', async () => {
    const r = await resolveJsRuntime({ hostNode: host });
    expect(r.requested).toBe('auto');
    expect(r.kind).not.toBe('none');
    expect(r.fellBack).toBe(false);
  });
});
