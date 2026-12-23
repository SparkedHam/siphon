# Contributing

Thanks for taking a look. Bug reports and pull requests are welcome.

## Setting up

You need Node 22 or newer.

```sh
npm install
npm run dev        # desktop app with hot reload
npm run tui        # terminal UI
```

## Before you open a pull request

```sh
npm run typecheck
npm test
npm run build && npm run build:tui
```

CI runs the same commands on macOS, Windows and Linux.

## Where things go

- `src/core/` holds everything both interfaces share: turning options into yt-dlp arguments, probing, the queue, storage and tool lookup. It has no dependencies and must not import from the interfaces. `types.ts`, `options.ts`, `format.ts` and `progress.ts` must also stay free of Node imports, because the desktop page uses them.
- A new yt-dlp option usually touches four places: the `DownloadOptions` type, `defaultOptions` and `buildArgs` in `src/core/options.ts` (with a test in `tests/options.test.ts`), the desktop form in `src/renderer/src/views/OptionsForm.tsx`, and the terminal form in `src/tui/options/fields.ts`.
- The desktop page never touches Node. Anything it needs from the system goes through `src/shared/ipc.ts`, `src/preload/index.ts` and a handler in `src/main/index.ts`.

## Reporting a failed download

Check first whether plain `yt-dlp <link>` fails the same way. If it does, the fix belongs in [yt-dlp](https://github.com/yt-dlp/yt-dlp), and updating yt-dlp (Settings, Tools) is the first thing to try.
