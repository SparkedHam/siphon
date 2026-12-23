// Every DownloadOptions field as a form row, grouped the way yt-dlp users think about them.

import {
  AUDIO_FORMATS,
  AUDIO_QUALITIES,
  canEmbedThumbnail,
  CONTAINERS,
  QUALITIES,
  SPONSORBLOCK_CATEGORIES,
  TEMPLATE_EXAMPLES,
} from '../../core/options';
import type { DownloadOptions } from '../../core/types';
import type { PickerItem } from '../components/Dialogs';
import type { Field } from '../components/Form';

type Patch = (patch: Partial<DownloadOptions>) => void;

type KeysOfType<T> = { [K in keyof DownloadOptions]: DownloadOptions[K] extends T ? K : never }[keyof DownloadOptions];

const items = (pairs: [string, string, string?][]): PickerItem[] => pairs.map(([value, label, hint]) => ({ value, label, hint }));

/** Adds the current value to a list when it is not one of the standard choices. */
function withCurrent(choices: PickerItem[], value: string, label: (v: string) => string): PickerItem[] {
  return choices.some((c) => c.value === value) ? choices : [...choices, { value, label: label(value) }];
}

const VIDEO_CODECS = items([
  ['auto', 'Any', 'Whatever is best at the chosen quality'],
  ['h264', 'H.264', 'Plays everywhere, tops out at 1080p on YouTube'],
  ['h265', 'H.265'],
  ['vp9', 'VP9'],
  ['av1', 'AV1', 'Smallest files, needs a recent device'],
]);

const AUDIO_CODECS = items([
  ['auto', 'Any'],
  ['aac', 'AAC', 'Plays everywhere'],
  ['opus', 'Opus', 'Better quality at the same size'],
]);

const BROWSERS = items([
  ['', 'None'],
  ['chrome', 'Chrome'],
  ['firefox', 'Firefox'],
  ['safari', 'Safari'],
  ['edge', 'Edge'],
  ['brave', 'Brave'],
  ['opera', 'Opera'],
  ['vivaldi', 'Vivaldi'],
  ['chromium', 'Chromium'],
]);

const FRAGMENT_CHOICES = ['1', '2', '4', '8', '16'];

export function optionFields(o: DownloadOptions, patch: Patch): Field[] {
  const audio = o.mode === 'audio';
  const exact = !!(o.customFormat.trim() || (!audio && o.formatVideoId) || o.formatAudioId);
  const lossyAudio = AUDIO_FORMATS.find((f) => f.value === o.audioFormat)?.lossy ?? false;

  const toggle = (key: KeysOfType<boolean>, label: string, hint: string, muted = false): Field => ({
    kind: 'toggle',
    key,
    label,
    hint,
    muted,
    value: o[key],
    set: (value) => patch({ [key]: value }),
  });
  const text = (key: KeysOfType<string>, label: string, hint: string, placeholder = 'Not set', muted = false): Field => ({
    kind: 'text',
    key,
    label,
    hint,
    placeholder,
    muted,
    value: o[key],
    set: (value) => patch({ [key]: value }),
  });
  const select = (key: KeysOfType<string>, label: string, choices: PickerItem[], hint: string, muted = false): Field => ({
    kind: 'select',
    key,
    label,
    hint,
    muted,
    value: o[key],
    choices,
    set: (value) => patch({ [key]: value }),
  });

  const templateChoice = TEMPLATE_EXAMPLES.find((t) => t.value === o.filenameTemplate)?.value ?? 'custom';

  return [
    { kind: 'section', label: 'Format' },
    select('mode', 'Download', items([['video', 'Video with audio'], ['audio', 'Audio only']]), 'Audio only extracts the sound track and skips the picture.'),
    select(
      'quality',
      'Quality',
      withCurrent(
        QUALITIES.map((q) => ({ value: q.value, label: q.label })),
        o.quality,
        (v) => `${v}p`,
      ),
      exact ? 'Ignored: an exact or custom format is set below.' : 'The tallest picture to accept. A video that has no such size gets the next one down.',
      audio || exact,
    ),
    select('container', 'Container', CONTAINERS.map((c) => ({ value: c.value, label: c.label, hint: c.hint })), 'The file type video and audio are merged into.', audio),
    select('videoCodec', 'Video codec', VIDEO_CODECS, 'Prefer one codec when the site offers several.', audio || exact),
    select('audioCodec', 'Audio codec', AUDIO_CODECS, 'Preferred sound codec for video downloads.', audio || exact),
    select('maxFps', 'Frame rate', items([['any', 'Any'], ['60', 'Up to 60 fps'], ['30', 'Up to 30 fps']]), 'Cap the frame rate. 30 fps files are much smaller.', audio || exact),
    toggle('recode', 'Re-encode to container', 'Convert instead of remuxing. Slow, but the file always matches the container.', audio || o.container === 'auto'),
    text('formatVideoId', 'Exact video format', 'A format id from the format table, such as 137. Overrides quality and codec.', 'Not set', audio),
    text('formatAudioId', 'Exact audio format', 'A format id from the format table, such as 140.'),
    text('customFormat', 'Custom -f expression', 'A raw yt-dlp format expression, such as bv*[height<=720]+ba. Overrides everything above.'),

    { kind: 'section', label: 'Audio' },
    select('audioFormat', 'Audio format', AUDIO_FORMATS.map((f) => ({ value: f.value, label: f.label, hint: f.lossy ? '' : 'Lossless or untouched' })), 'What audio-only downloads are converted to.', !audio),
    select(
      'audioQuality',
      'Audio quality',
      withCurrent(
        AUDIO_QUALITIES.map((q) => ({ value: q.value, label: q.label })),
        o.audioQuality,
        (v) => v,
      ),
      lossyAudio ? 'Bitrate for the converted audio.' : 'Not used: this format is lossless or keeps the original stream.',
      !audio || !lossyAudio,
    ),

    { kind: 'section', label: 'Output' },
    text('outputDir', 'Save to folder', 'Where files are saved. The folder is created if it does not exist.'),
    {
      kind: 'select',
      key: 'filenameTemplatePick',
      label: 'File name pattern',
      hint: 'Pick a ready-made pattern, or write your own in the next row.',
      value: templateChoice,
      choices: [...TEMPLATE_EXAMPLES.map((t) => ({ value: t.value, label: t.label, hint: t.value })), ...(templateChoice === 'custom' ? [{ value: 'custom', label: 'Custom' }] : [])],
      set: (value) => {
        if (value !== 'custom') patch({ filenameTemplate: value });
      },
    },
    text('filenameTemplate', 'File name template', 'yt-dlp output template. %(title)s, %(id)s, %(uploader)s and %(ext)s are the common pieces.'),
    toggle('restrictFilenames', 'Plain ASCII file names', 'Replace spaces and special characters so names are safe in scripts.'),
    toggle('windowsFilenames', 'Windows-safe file names', 'Avoid characters Windows does not allow, on any system.'),
    select(
      'overwrite',
      'If the file exists',
      items([
        ['default', 'Keep it and skip', 'yt-dlp default: the video is not downloaded again'],
        ['skip', 'Never overwrite anything'],
        ['overwrite', 'Download again and replace'],
      ]),
      'What to do when a file with the same name is already there.',
    ),
    toggle('useArchive', 'Remember finished videos', 'Keep a list of what was downloaded and skip those next time. Handy for channels.'),

    { kind: 'section', label: 'Subtitles' },
    toggle('subsEnabled', 'Download subtitles', 'Fetch subtitles when the video has them.'),
    toggle('subsAuto', 'Include auto-generated', 'Also accept machine-made captions.', !o.subsEnabled),
    text('subsLangs', 'Languages', 'Comma-separated language codes. en.* matches every English variant, all means everything.', 'en.*', !o.subsEnabled),
    toggle('subsEmbed', 'Embed in the video file', 'Put subtitles inside the file instead of next to it. Video downloads only.', !o.subsEnabled || audio),
    select('subsFormat', 'Subtitle format', items([['best', 'Original'], ['srt', 'SRT'], ['vtt', 'WebVTT'], ['ass', 'ASS']]), 'Convert subtitles to one format.', !o.subsEnabled),

    { kind: 'section', label: 'Embedding' },
    toggle(
      'embedThumbnail',
      'Embed thumbnail',
      canEmbedThumbnail(o) ? 'Use the thumbnail as the cover image of the file.' : 'Not possible with this container or audio format, so it is skipped.',
      !canEmbedThumbnail(o),
    ),
    toggle('embedMetadata', 'Embed metadata', 'Write title, uploader and date into the file.'),
    toggle('embedChapters', 'Embed chapters', 'Keep chapter markers. Video downloads only.', audio),
    toggle('writeThumbnail', 'Save thumbnail file', 'Write the thumbnail as a separate image.'),
    toggle('writeDescription', 'Save description file', 'Write the description as a .description text file.'),
    toggle('writeInfoJson', 'Save info JSON', 'Write all the metadata yt-dlp found as a .info.json file.'),

    { kind: 'section', label: 'SponsorBlock' },
    select(
      'sponsorBlockMode',
      'Sponsor segments',
      items([
        ['off', 'Leave alone'],
        ['mark', 'Mark as chapters'],
        ['remove', 'Cut out of the file'],
      ]),
      'Uses the community SponsorBlock database (YouTube only).',
    ),
    {
      kind: 'multi',
      key: 'sponsorBlockCategories',
      label: 'Segment types',
      hint: 'Which kinds of segment to mark or cut.',
      muted: o.sponsorBlockMode === 'off',
      values: o.sponsorBlockCategories,
      choices: SPONSORBLOCK_CATEGORIES.map((c) => ({ value: c.value, label: c.label })),
      set: (values) => patch({ sponsorBlockCategories: values }),
    },

    { kind: 'section', label: 'Trim' },
    text('timeStart', 'Start at', 'Download from this time only, as 1:30 or 90. Empty means the beginning.', 'Beginning'),
    text('timeEnd', 'End at', 'Stop at this time, as 5:00 or 300. Empty means the end.', 'End'),
    toggle('forceKeyframes', 'Exact cuts', 'Re-encode around the cut points so the clip starts exactly on time. Slower.', !o.timeStart.trim() && !o.timeEnd.trim()),
    toggle('splitChapters', 'Split into chapters', 'Write one file per chapter as well.'),

    { kind: 'section', label: 'Playlist' },
    toggle('noPlaylist', 'Single video only', 'When a link points at a video inside a playlist, take just that video.'),
    text('playlistItems', 'Playlist items', 'Which entries to take when a whole playlist is one download, as 1-5,8,10-.', 'All'),

    { kind: 'section', label: 'Network' },
    text('rateLimit', 'Speed limit', 'Maximum download speed, as 500K or 4M. Empty means no limit.', 'No limit'),
    {
      kind: 'select',
      key: 'concurrentFragments',
      label: 'Parallel fragments',
      hint: 'How many pieces of a stream to fetch at once. More is faster on good connections.',
      value: String(o.concurrentFragments),
      choices: withCurrent(
        FRAGMENT_CHOICES.map((v) => ({ value: v, label: v })),
        String(o.concurrentFragments),
        (v) => v,
      ),
      set: (value) => patch({ concurrentFragments: Math.max(1, Number(value) || 1) }),
    },
    text('retries', 'Retries', 'How many times to retry a failed request. Empty uses the yt-dlp default of 10.', 'Default'),
    text('proxy', 'Proxy', 'Proxy URL, such as socks5://127.0.0.1:1080.', 'None'),
    select('forceIp', 'IP version', items([['auto', 'Automatic'], ['4', 'IPv4 only'], ['6', 'IPv6 only']]), 'Force one IP version when a site blocks the other.'),
    text('sleepInterval', 'Pause between downloads', 'Seconds to wait before each download. Helps with sites that rate limit.', 'None'),

    { kind: 'section', label: 'Cookies' },
    select('cookiesFromBrowser', 'Use cookies from', BROWSERS, 'Borrow your login from a browser for private or age-restricted videos.'),
    text('cookiesFile', 'Cookies file', 'Path to a cookies.txt file in Netscape format.', 'None'),

    { kind: 'section', label: 'Advanced' },
    toggle('liveFromStart', 'Live streams from the start', 'Download a running live stream from its beginning instead of from now.'),
    text('extraArgs', 'Extra arguments', 'Anything else, typed exactly as on the yt-dlp command line.', 'None'),
  ];
}

/** Keys of DownloadOptions that have a row in the editor. Used by the tests to prove nothing is missing. */
export function coveredOptionKeys(fields: Field[]): string[] {
  return fields.flatMap((f) => (f.kind === 'section' ? [] : [f.key]));
}
