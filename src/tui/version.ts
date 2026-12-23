import fs from 'node:fs';

// Filled in by scripts/build-tui.mjs. When running from source, read package.json instead.
declare const __SIPHON_VERSION__: string | undefined;

export function appVersion(): string {
  if (typeof __SIPHON_VERSION__ === 'string') return __SIPHON_VERSION__;
  try {
    const pkg = JSON.parse(fs.readFileSync(new URL('../../package.json', import.meta.url), 'utf8')) as { version?: string };
    return pkg.version ?? '0.0.0';
  } catch {
    return '0.0.0';
  }
}
