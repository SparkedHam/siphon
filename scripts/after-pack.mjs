// electron-builder hook: runs once the app folder is laid out, before the installers are made.
//
// On Linux the desktop app cannot start without a graphical display, which is the normal
// state of an SSH session or a server. So the `siphon` command becomes a small launcher:
// with a display it starts the desktop app as before, and without one, or when given --tui,
// it opens the terminal UI, run by the Node runtime inside the Electron binary. The .deb and
// the AppImage both start the app through this file, so both get the fallback.

import { execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// The real binary sits next to the launcher with "-bin" added to its name.
const LAUNCHER = `#!/bin/sh
# Starts Siphon. The desktop app needs a graphical display. Without one (an SSH session,
# a server), or when given --tui, this opens the terminal UI instead, run by the Node
# runtime inside the app.
self=$(readlink -f -- "$0")
tui=
[ -z "$DISPLAY" ] && [ -z "$WAYLAND_DISPLAY" ] && tui=1
# --tui asks for the terminal UI even when there is a display. It is passed on, and ignored there.
for arg in "$@"; do
  case "$arg" in
    --tui) tui=1 ;;
    --) break ;;
  esac
done
if [ -n "$tui" ]; then
  # The AppImage adds --no-sandbox on some systems. It is meant for the desktop app.
  for arg in "$@"; do
    shift
    [ "$arg" = --no-sandbox ] || set -- "$@" "$arg"
  done
  export ELECTRON_RUN_AS_NODE=1
  exec "$self-bin" "$(dirname -- "$self")/resources/tui/siphon.mjs" "$@"
fi
exec "$self-bin" "$@"
`;

export default async function afterPack(context) {
  if (context.electronPlatformName !== 'linux') return;

  const launcher = path.join(context.appOutDir, context.packager.executableName);
  const tuiDir = path.join(context.appOutDir, 'resources', 'tui');

  // Always rebuilt here, so the packaged terminal UI can never be a stale one.
  execFileSync(process.execPath, [path.join(root, 'scripts', 'build-tui.mjs')], { stdio: 'inherit' });
  await fs.mkdir(tuiDir, { recursive: true });
  await fs.copyFile(path.join(root, 'dist', 'tui', 'siphon.mjs'), path.join(tuiDir, 'siphon.mjs'));

  await fs.rename(launcher, `${launcher}-bin`);
  await fs.writeFile(launcher, LAUNCHER, { mode: 0o755 });
}
