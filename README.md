# Siphon

[![CI](https://github.com/SparkedHam/siphon/actions/workflows/ci.yml/badge.svg)](https://github.com/SparkedHam/siphon/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

**[siphonapp.net](https://siphonapp.net)** · [Download](https://siphonapp.net/download/) · [Supported sites](https://siphonapp.net/sites/)

A download manager for [yt-dlp](https://github.com/yt-dlp/yt-dlp). Paste a link, pick a quality and a file type, and it handles the rest: a queue with pause and resume, playlists, presets, history, and every yt-dlp option when you want it.

It comes as a desktop app for macOS, Windows and Linux, and as a full-screen terminal UI that works well over SSH. Both share the same settings, presets and history.

![The download queue in the desktop app](docs/screenshots/queue-dark.png)

| Dark | Light |
| --- | --- |
| ![Choosing quality and file type, dark theme](docs/screenshots/download-dark.png) | ![Choosing quality and file type, light theme](docs/screenshots/download-light.png) |

## Features

- **One link**: looks it up, shows the title and thumbnail, and offers only the qualities that video really has, with a size estimate.
- **Video or audio**: quality, file type (MP4, MKV, WebM, MOV), codec preference, or audio extraction to MP3, M4A, Opus, FLAC and others.
- **Exact formats**: the full format table when you want one specific stream.
- **Playlists and channels**: tick the items you want (shift-click selects a range), optionally into a folder named after the playlist, optionally numbered.
- **Several links at once**: paste them together and they queue with the same settings.
- **Queue**: runs a few downloads at a time, with pause, resume, cancel, retry and a per-download log. Temporary failures (HTTP 403, timeouts) are retried automatically up to three times. Unfinished downloads survive a restart, paused.
- **Presets**: named sets of options. A few are built in; save your own from any download.
- **History**: search finished downloads, reopen the file, or download again.
- **Everything else yt-dlp can do**: subtitles, embedded thumbnails, metadata and chapters, SponsorBlock, trimming, rate limits, proxy, browser cookies, a download archive, and a free-text box for any other argument. The Advanced tab shows the equivalent `yt-dlp` command.
- **Dark and light themes**: follows the system by default.

<details>
<summary>More screenshots</summary>

![The exact formats table](docs/screenshots/formats-dark.png)

![The tools section of Settings](docs/screenshots/tools-dark.png)

</details>

## Install

The [download page](https://siphonapp.net/download/) has the installer for each system. Every tagged version is also on the [Releases](https://github.com/SparkedHam/siphon/releases) page:

| System | File |
| --- | --- |
| macOS | the `.dmg` (`arm64` for Apple Silicon, `x64` for Intel) |
| Windows | the `.exe` installer |
| Linux | the `.AppImage` or the `.deb` |
| Any, terminal only | `siphon.mjs` (needs Node 22 or newer) |

The installers are not signed, so the first launch needs one extra step:

- **macOS**: open the app once, dismiss the warning, then go to System Settings, Privacy & Security, and choose **Open Anyway**. Or run `xattr -dr com.apple.quarantine /Applications/Siphon.app`.
- **Windows**: on the SmartScreen prompt, choose **More info**, then **Run anyway**.

Siphon has been developed and tested on macOS. The Windows and Linux builds come from the same code and are built by CI, but they have had much less hands-on testing. Reports are welcome.

### yt-dlp, ffmpeg and a JavaScript runtime

Siphon does not bundle yt-dlp or ffmpeg. It uses the copies already on your computer (Homebrew, winget, scoop, apt and so on). If one is missing, it offers to download it into its own data folder: yt-dlp from the [official releases](https://github.com/yt-dlp/yt-dlp/releases), and ffmpeg from the [ffmpeg-static](https://github.com/eugeneware/ffmpeg-static) builds. Settings, Tools shows what is in use and can update yt-dlp.

Both downloads are checked against a SHA-256 checksum before they are installed, and a file that does not match is discarded. yt-dlp is checked against the checksum list published with its release, and ffmpeg against checksums pinned in Siphon's source for the one ffmpeg release it uses. This catches a corrupted or swapped file; it cannot vouch for what the publishers themselves put in a release.

YouTube needs a JavaScript runtime to unlock every format. Siphon picks one automatically (Deno or Node if installed, otherwise the one built into the app), and Settings, Tools lets you choose Deno, Node.js, Bun, QuickJS, the built-in one, a custom path, or none.

## Terminal UI

```
 Siphon  [1 Queue]  2 History   3 Presets   4 Settings                                2 running
 ──────────────────────────────────────────────────────────────────────────────────────────────
 2 downloads                                                                    Total 1.17 MB/s
 > Running   Sintel - Open Movie by Blender Foundation                               720p · MP4
   ██░░░░░░░░░░░░░░░░░░ 9%   Downloading part 1 of 2 · 7.44 MB of 38.9 MB · 600 KB/s · 53s left
   Running   Spring - Blender Open Movie                                             720p · MP4
   ░░░░░░░░░░░░░░░░░░░░ 2%   Downloading part 1 of 2 · 1.58 MB of 32.2 MB · 598 KB/s · 52s left
 ──────────────────────────────────────────────────────────────────────────────────────────────
 Link: https://www.youtube.com/watch?v=eRsGyueVLvQ
 Folder: ~/Videos
 ──────────────────────────────────────────────────────────────────────────────────────────────
 n New download   p Pause   c Cancel   x Remove   l Log   P Pause all   1-4 Tabs   q Quit
```

```sh
node siphon.mjs                  # open the terminal UI
node siphon.mjs <url> [url ...]  # open with these links ready to download
```

On Linux the `.deb` and the `.AppImage` include the terminal UI too. With no graphical display, such as over SSH, the `siphon` command opens it instead of the desktop app, and takes the same arguments. `siphon --tui` opens it even when there is a display.

Every screen lists its keys in the footer. `n` starts a new download, `1` to `4` switch tabs, Esc goes back and `q` quits. It needs a terminal of at least 60 by 16, and honours `NO_COLOR`.

## Build from source

Requires Node 22 or newer.

```sh
git clone https://github.com/SparkedHam/siphon.git
cd siphon
npm install

npm run dev        # desktop app with hot reload
npm run tui        # terminal UI
```

To package it:

```sh
npm run dist:mac     # release/*.dmg, for Apple Silicon and Intel
npm run dist:win     # release/*.exe             (run on Windows)
npm run dist:linux   # release/*.AppImage, *.deb (run on Linux)
npm run pack         # just the unpacked app, quicker for a local check

npm run build:tui    # dist/tui/siphon.mjs, a single file that needs only Node
```

After `npm run build:tui`, `npm link` puts a `siphon` command on your PATH.

Pushing a tag such as `v0.1.0` runs the release workflow, which builds all of the above on GitHub's macOS, Windows and Linux runners and attaches them to a draft release.

## How it is put together

```
src/core/       shared logic, no dependencies: options -> arguments, probing, queue, storage, tool lookup
src/main/       Electron main process
src/preload/    the bridge the page is allowed to call
src/renderer/   the desktop interface (React)
src/tui/        the terminal interface (Ink)
src/shared/     types shared by main, preload and renderer
tests/          unit tests (npm test)
```

Settings, presets, history and downloaded tools live in one folder, shared by both interfaces:

| System  | Folder                                  |
| ------- | --------------------------------------- |
| macOS   | `~/Library/Application Support/siphon`  |
| Windows | `%APPDATA%\siphon`                      |
| Linux   | `~/.config/siphon`                      |

Set `SIPHON_DATA_DIR` to use a different one.

Siphon has no telemetry and no accounts. Its only network traffic is what yt-dlp sends to the sites you download from, the thumbnails shown in the app, and the tool downloads described above when you ask for them.

See [CONTRIBUTING.md](CONTRIBUTING.md) if you want to change something.

## Responsible use

Download only what you have the right to. Sites' terms of service and copyright law apply to what you save. Siphon is not affiliated with yt-dlp, FFmpeg, or any site it can download from.

## License

[MIT](LICENSE). yt-dlp and FFmpeg are separate projects under their own licenses and are not distributed with Siphon.
