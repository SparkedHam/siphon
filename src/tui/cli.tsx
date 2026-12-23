// Entry point of the terminal UI: `siphon [url...]`.

import { render } from 'ink';
import { Engine } from '../core/engine';
import { App } from './App';
import { helpText, parseArgs } from './args';
import { appVersion } from './version';

const SHOW_CURSOR = '\u001b[?25h';

async function main(): Promise<void> {
  const parsed = parseArgs(process.argv.slice(2));
  if (parsed.kind === 'help') {
    process.stdout.write(helpText(appVersion()));
    return;
  }
  if (parsed.kind === 'version') {
    process.stdout.write(`${appVersion()}\n`);
    return;
  }
  if (parsed.kind === 'error') {
    process.stderr.write(`siphon: ${parsed.message}\nRun "siphon --help" to see what it accepts.\n`);
    process.exitCode = 2;
    return;
  }
  if (!process.stdout.isTTY || !process.stdin.isTTY) {
    process.stderr.write('siphon: the terminal UI needs an interactive terminal, and its input or output is redirected.\nRun it directly in a terminal window, or use yt-dlp itself in scripts.\n');
    process.exitCode = 1;
    return;
  }

  const engine = new Engine({ hostNode: { path: process.execPath } });
  let closing = false;

  const close = async (code: number): Promise<void> => {
    if (closing) return;
    closing = true;
    const limit = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms).unref());
    // Pause running downloads and wait for settings and the queue to reach disk.
    await Promise.race([engine.shutdown().catch(() => undefined), limit(3000)]);
    instance.unmount();
    await Promise.race([instance.waitUntilExit().catch(() => undefined), limit(1000)]);
    process.exit(code);
  };

  const instance = render(<App engine={engine} initialUrls={parsed.urls} onQuit={() => void close(0)} />, {
    exitOnCtrlC: false,
    alternateScreen: true,
    interactive: true,
  });

  process.on('SIGINT', () => void close(130));
  process.on('SIGTERM', () => void close(143));
  process.on('SIGHUP', () => void close(129));
  // Ink leaves the alternate screen on any exit; this covers the cursor if a crash beats it to it.
  process.on('exit', () => {
    if (process.stdout.isTTY) process.stdout.write(SHOW_CURSOR);
  });

  const crash = (error: unknown) => {
    if (closing) return;
    closing = true;
    try {
      engine.manager.shutdown();
      instance.unmount();
    } catch {
      // Nothing more to do; the message below still gets out.
    }
    const message = error instanceof Error ? error.stack ?? error.message : String(error);
    process.stderr.write(`\nSiphon ran into a problem and had to close. Running downloads were paused.\n${message}\n`);
    process.exit(1);
  };
  process.on('uncaughtException', crash);
  process.on('unhandledRejection', crash);

  // A screen that throws while rendering makes Ink unmount and reject here.
  instance.waitUntilExit().then(
    () => void close(0),
    (error: unknown) => crash(error),
  );
}

void main();
