import { useState } from 'react';
import { bitrateLabel, codecLabel, formatBytes, resolutionLabel } from '../../../core/format';
import {
  AUDIO_FORMATS,
  AUDIO_QUALITIES,
  canEmbedThumbnail,
  commandPreview,
  CONTAINERS,
  SPONSORBLOCK_CATEGORIES,
  TEMPLATE_EXAMPLES,
} from '../../../core/options';
import type { DownloadOptions, FormatInfo, VideoInfo } from '../../../core/types';
import { Icon } from '../components/Icon';
import { Button, Field, IconButton, Notice, Segmented, Select, TextField, Toggle } from '../components/ui';
import { qualityChoices } from '../lib/estimate';
import { api, useApp } from '../state';

type Change = (patch: Partial<DownloadOptions>) => void;

interface FormProps {
  options: DownloadOptions;
  onChange: Change;
  info?: VideoInfo;
}

/** Mode, quality and container: the three choices most downloads need. */
export function Basics({ options: o, onChange, info }: FormProps) {
  const exact = !!(o.formatVideoId || o.formatAudioId || o.customFormat.trim());
  const container = CONTAINERS.find((c) => c.value === o.container);
  const audioFormat = AUDIO_FORMATS.find((f) => f.value === o.audioFormat);
  return (
    <>
      <Segmented
        label="Save as"
        value={o.mode}
        onChange={(mode) => onChange({ mode })}
        options={[
          { value: 'video', label: 'Video', icon: 'film' },
          { value: 'audio', label: 'Audio only', icon: 'music' },
        ]}
      />
      {o.mode === 'video' ? (
        <>
          <Select
            label="Quality"
            value={o.quality}
            disabled={exact}
            options={qualityChoices(info, o.quality)}
            onChange={(quality) => onChange({ quality })}
            hint={exact ? 'Set by the exact format you picked' : undefined}
          />
          <Select
            label="File type"
            value={o.container}
            options={CONTAINERS.map((c) => ({ value: c.value, label: c.label }))}
            onChange={(next) => onChange({ container: next })}
            hint={container?.hint}
          />
        </>
      ) : (
        <>
          <Select
            label="Audio format"
            value={o.audioFormat}
            options={AUDIO_FORMATS.map((f) => ({ value: f.value, label: f.label }))}
            onChange={(next) => onChange({ audioFormat: next })}
          />
          <Select
            label="Bitrate"
            value={o.audioQuality}
            disabled={!audioFormat?.lossy}
            options={
              AUDIO_QUALITIES.some((q) => q.value === o.audioQuality)
                ? AUDIO_QUALITIES
                : [...AUDIO_QUALITIES, { value: o.audioQuality, label: o.audioQuality }]
            }
            onChange={(audioQuality) => onChange({ audioQuality })}
            hint={audioFormat?.lossy ? undefined : 'Not used for lossless or original audio'}
          />
        </>
      )}
    </>
  );
}

function FormatTab({ options: o, onChange, basics, info }: FormProps & { basics?: boolean }) {
  const exact = !!(o.formatVideoId || o.formatAudioId);
  return (
    <>
      {basics && (
        <div className="grid">
          <Basics options={o} onChange={onChange} info={info} />
        </div>
      )}
      {o.mode === 'video' && (
        <>
          {exact && (
            <Notice kind="accent" title="An exact format is selected" action={<Button size="small" onClick={() => onChange({ formatVideoId: '', formatAudioId: '' })}>Clear it</Button>}>
              The codec and frame rate rules below are skipped until you clear it.
            </Notice>
          )}
          <div className="grid">
            <Select
              label="Video codec"
              value={o.videoCodec}
              onChange={(videoCodec) => onChange({ videoCodec })}
              options={[
                { value: 'auto', label: 'Best available' },
                { value: 'h264', label: 'H.264 (plays anywhere)' },
                { value: 'h265', label: 'H.265 / HEVC' },
                { value: 'vp9', label: 'VP9' },
                { value: 'av1', label: 'AV1 (smallest)' },
              ]}
              hint="A preference. Resolution wins if the codec is not offered at it."
            />
            <Select
              label="Audio codec"
              value={o.audioCodec}
              onChange={(audioCodec) => onChange({ audioCodec })}
              options={[
                { value: 'auto', label: 'Best available' },
                { value: 'aac', label: 'AAC (plays anywhere)' },
                { value: 'opus', label: 'Opus' },
              ]}
            />
            <Select
              label="Frame rate"
              value={o.maxFps}
              onChange={(maxFps) => onChange({ maxFps })}
              options={[
                { value: 'any', label: 'Highest available' },
                { value: '60', label: 'Up to 60 fps' },
                { value: '30', label: 'Up to 30 fps' },
              ]}
            />
          </div>
          <Toggle
            label="Re-encode to fit the file type"
            hint="Slow. Without this, streams are copied as they are, which is instant and lossless."
            checked={o.recode}
            disabled={o.container === 'auto'}
            onChange={(recode) => onChange({ recode })}
          />
        </>
      )}
      <TextField
        label="Format expression"
        mono
        value={o.customFormat}
        onChange={(customFormat) => onChange({ customFormat })}
        placeholder="bv*[height<=1080]+ba/b"
        hint="Optional. yt-dlp's own -f syntax. When filled in, it replaces the quality and codec choices."
      />
    </>
  );
}

function FormatRows({
  title,
  formats,
  selected,
  onPick,
  video,
}: {
  title: string;
  formats: FormatInfo[];
  selected: string;
  onPick: (id: string) => void;
  video: boolean;
}) {
  if (!formats.length) return null;
  return (
    <div className="stack" style={{ gap: 8 }}>
      <span className="section-title">{title}</span>
      <div className="table-wrap">
        <table className="formats">
          <thead>
            <tr>
              <th aria-label="Selected" />
              <th>{video ? 'Resolution' : 'Language'}</th>
              <th>Codec</th>
              <th className="num">Bitrate</th>
              <th className="num">Size</th>
              <th>Type</th>
              <th>ID</th>
              <th>Notes</th>
            </tr>
          </thead>
          <tbody>
            {formats.map((f) => {
              const notes = [
                f.hasVideo && f.hasAudio ? 'includes audio' : '',
                f.dynamicRange && f.dynamicRange !== 'SDR' ? f.dynamicRange : '',
                f.protocol?.startsWith('m3u8') ? 'HLS' : '',
                !video ? (f.note ?? '') : '',
              ].filter(Boolean);
              const isSelected = selected === f.id;
              return (
                <tr
                  key={f.id}
                  aria-selected={isSelected}
                  tabIndex={0}
                  onClick={() => onPick(isSelected ? '' : f.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onPick(isSelected ? '' : f.id);
                    }
                  }}
                >
                  <td>
                    <span className="radio-dot" />
                  </td>
                  <td>{video ? resolutionLabel(f) : (f.language ?? '')}</td>
                  <td>{[codecLabel(f.vcodec), video ? codecLabel(f.acodec) : ''].filter(Boolean).join(' + ') || codecLabel(f.acodec)}</td>
                  <td className="num">{bitrateLabel(video ? f.tbr : (f.abr ?? f.tbr))}</td>
                  <td className="num">{f.filesize ? `${f.filesizeApprox ? '~' : ''}${formatBytes(f.filesize)}` : ''}</td>
                  <td>{f.ext}</td>
                  <td className="mono">{f.id}</td>
                  <td className="muted">{notes.join(', ')}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function ExactFormatsTab({ options: o, onChange, info }: FormProps) {
  if (!info) {
    return <p className="muted">Fetch a single video to see every format it offers and pick one exactly.</p>;
  }
  const byQuality = (a: FormatInfo, b: FormatInfo) => (b.height ?? 0) - (a.height ?? 0) || (b.fps ?? 0) - (a.fps ?? 0) || (b.tbr ?? 0) - (a.tbr ?? 0);
  const video = info.formats.filter((f) => f.hasVideo).sort(byQuality);
  const audio = info.formats.filter((f) => f.hasAudio && !f.hasVideo).sort((a, b) => (b.abr ?? b.tbr ?? 0) - (a.abr ?? a.tbr ?? 0));
  return (
    <>
      <p className="muted">
        Pick a row to download exactly that stream. Leave both empty to let the quality setting decide.
        {(o.formatVideoId || o.formatAudioId) && (
          <>
            {' '}
            <button type="button" className="link" onClick={() => onChange({ formatVideoId: '', formatAudioId: '' })}>
              Clear selection
            </button>
          </>
        )}
      </p>
      {o.mode === 'video' && (
        <FormatRows title="Video" video formats={video} selected={o.formatVideoId} onPick={(formatVideoId) => onChange({ formatVideoId })} />
      )}
      <FormatRows title="Audio" video={false} formats={audio} selected={o.formatAudioId} onPick={(formatAudioId) => onChange({ formatAudioId })} />
    </>
  );
}

const COMMON_LANGS = ['en', 'es', 'fr', 'de', 'pt', 'it', 'ja', 'ko', 'zh-Hans', 'hi', 'ar', 'ru'];

function SubtitlesTab({ options: o, onChange, info }: FormProps) {
  const chosen = o.subsLangs.split(',').map((s) => s.trim()).filter(Boolean);
  const manual = info?.subtitleLangs ?? [];
  const auto = o.subsAuto ? (info?.autoSubtitleLangs ?? []).filter((l) => COMMON_LANGS.includes(l) && !manual.includes(l)) : [];
  const offered = info ? [...manual.slice(0, 30), ...auto] : [];
  const toggleLang = (lang: string) => {
    const next = chosen.includes(lang) ? chosen.filter((l) => l !== lang) : [...chosen.filter((l) => l !== 'all'), lang];
    onChange({ subsLangs: next.join(',') });
  };
  return (
    <>
      <Toggle label="Download subtitles" checked={o.subsEnabled} onChange={(subsEnabled) => onChange({ subsEnabled })} />
      {o.subsEnabled && (
        <>
          {info && !manual.length && !o.subsAuto && (
            <Notice kind="warn" title="This video has no uploaded subtitles">
              Turn on auto-generated captions below to get the machine-made ones.
            </Notice>
          )}
          <Toggle
            label="Include auto-generated captions"
            hint="Machine-made captions, used when the uploader did not provide any."
            checked={o.subsAuto}
            onChange={(subsAuto) => onChange({ subsAuto })}
          />
          <TextField
            label="Languages"
            mono
            value={o.subsLangs}
            onChange={(subsLangs) => onChange({ subsLangs })}
            placeholder="en.*,es"
            hint='Comma-separated codes. "en.*" matches every English variant; "all" takes everything.'
          />
          {offered.length > 0 && (
            <div className="chips" role="group" aria-label="Available languages">
              {offered.map((lang) => (
                <button key={lang} type="button" className="chip" aria-pressed={chosen.includes(lang)} onClick={() => toggleLang(lang)}>
                  {lang}
                </button>
              ))}
            </div>
          )}
          <div className="grid">
            <Select
              label="Subtitle format"
              value={o.subsFormat}
              onChange={(subsFormat) => onChange({ subsFormat })}
              options={[
                { value: 'best', label: 'As provided' },
                { value: 'srt', label: 'SRT' },
                { value: 'vtt', label: 'WebVTT' },
                { value: 'ass', label: 'ASS' },
              ]}
            />
          </div>
          <Toggle
            label="Embed in the video file"
            hint="Off saves a separate subtitle file next to the video."
            checked={o.subsEmbed}
            disabled={o.mode === 'audio'}
            onChange={(subsEmbed) => onChange({ subsEmbed })}
          />
        </>
      )}
    </>
  );
}

function ExtrasTab({ options: o, onChange, info }: FormProps) {
  const thumbOk = canEmbedThumbnail(o);
  const toggleCategory = (value: string) => {
    const has = o.sponsorBlockCategories.includes(value);
    onChange({ sponsorBlockCategories: has ? o.sponsorBlockCategories.filter((c) => c !== value) : [...o.sponsorBlockCategories, value] });
  };
  return (
    <>
      <div className="stack" style={{ gap: 6 }}>
        <span className="section-title">Inside the file</span>
        <Toggle
          label="Embed thumbnail as cover art"
          hint={thumbOk ? undefined : o.mode === 'audio' ? 'Not supported for this audio format.' : 'Not supported in WebM. Choose MP4 or MKV.'}
          checked={o.embedThumbnail && thumbOk}
          disabled={!thumbOk}
          onChange={(embedThumbnail) => onChange({ embedThumbnail })}
        />
        <Toggle label="Embed title, uploader and date" checked={o.embedMetadata} onChange={(embedMetadata) => onChange({ embedMetadata })} />
        {o.mode === 'video' && (
          <Toggle
            label="Embed chapter markers"
            hint={info && !info.chapterCount ? 'This video has no chapters.' : undefined}
            checked={o.embedChapters}
            onChange={(embedChapters) => onChange({ embedChapters })}
          />
        )}
      </div>
      <div className="stack" style={{ gap: 6 }}>
        <span className="section-title">Extra files next to it</span>
        <Toggle label="Thumbnail image" checked={o.writeThumbnail} onChange={(writeThumbnail) => onChange({ writeThumbnail })} />
        <Toggle label="Description text file" checked={o.writeDescription} onChange={(writeDescription) => onChange({ writeDescription })} />
        <Toggle label="Metadata as JSON" checked={o.writeInfoJson} onChange={(writeInfoJson) => onChange({ writeInfoJson })} />
      </div>
      <div className="stack" style={{ gap: 10 }}>
        <span className="section-title">SponsorBlock</span>
        <div className="grid">
          <Select
            label="Sponsored segments"
            value={o.sponsorBlockMode}
            onChange={(sponsorBlockMode) => onChange({ sponsorBlockMode })}
            options={[
              { value: 'off', label: 'Leave as is' },
              { value: 'mark', label: 'Mark as chapters' },
              { value: 'remove', label: 'Cut out of the file' },
            ]}
            hint="Uses the community SponsorBlock database (YouTube only)."
          />
        </div>
        {o.sponsorBlockMode !== 'off' && (
          <div className="chips" role="group" aria-label="Segment types">
            {SPONSORBLOCK_CATEGORIES.map((c) => (
              <button key={c.value} type="button" className="chip" aria-pressed={o.sponsorBlockCategories.includes(c.value)} onClick={() => toggleCategory(c.value)}>
                {c.label}
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="stack" style={{ gap: 10 }}>
        <span className="section-title">Trim</span>
        <div className="grid">
          <TextField label="Start at" value={o.timeStart} onChange={(timeStart) => onChange({ timeStart })} placeholder="0:00" hint="Leave empty for the beginning" />
          <TextField label="End at" value={o.timeEnd} onChange={(timeEnd) => onChange({ timeEnd })} placeholder="end" hint="Leave empty for the end" />
        </div>
        {(o.timeStart.trim() || o.timeEnd.trim()) && (
          <Toggle
            label="Cut exactly at these times"
            hint="Re-encodes around the cut points. Without it, cuts snap to the nearest keyframe, a few seconds off."
            checked={o.forceKeyframes}
            onChange={(forceKeyframes) => onChange({ forceKeyframes })}
          />
        )}
        <Toggle label="Also save each chapter as its own file" checked={o.splitChapters} onChange={(splitChapters) => onChange({ splitChapters })} />
      </div>
    </>
  );
}

function OutputTab({ options: o, onChange }: FormProps) {
  const { platform } = useApp();
  const chooseFolder = async () => {
    const dir = await api.chooseFolder(o.outputDir);
    if (dir) onChange({ outputDir: dir });
  };
  return (
    <>
      <TextField
        label="Save to"
        value={o.outputDir}
        onChange={(outputDir) => onChange({ outputDir })}
        trailing={
          <Button icon="folder" onClick={chooseFolder}>
            Choose
          </Button>
        }
      />
      <div className="grid">
        <TextField
          className="span-2"
          label="File name pattern"
          mono
          value={o.filenameTemplate}
          onChange={(filenameTemplate) => onChange({ filenameTemplate })}
          hint="yt-dlp output template. A slash creates subfolders."
        />
        <Select
          label="Common patterns"
          value={TEMPLATE_EXAMPLES.some((t) => t.value === o.filenameTemplate) ? o.filenameTemplate : ''}
          onChange={(value) => value && onChange({ filenameTemplate: value })}
          options={[{ value: '', label: 'Custom' }, ...TEMPLATE_EXAMPLES.map((t) => ({ value: t.value, label: t.label }))]}
        />
        <Select
          label="If the file already exists"
          value={o.overwrite}
          onChange={(overwrite) => onChange({ overwrite })}
          options={[
            { value: 'default', label: 'Skip the video, redo extras' },
            { value: 'skip', label: 'Skip everything' },
            { value: 'overwrite', label: 'Download again and replace' },
          ]}
        />
      </div>
      <div className="stack" style={{ gap: 6 }}>
        <Toggle
          label="Remember what I have downloaded"
          hint="Keeps a list of finished video IDs and skips them next time. Handy for re-running a playlist or channel."
          checked={o.useArchive}
          onChange={(useArchive) => onChange({ useArchive })}
        />
        <Toggle
          label="Plain ASCII file names"
          hint="Replaces spaces and special characters."
          checked={o.restrictFilenames}
          onChange={(restrictFilenames) => onChange({ restrictFilenames })}
        />
        {platform !== 'win32' && (
          <Toggle
            label="Windows-safe file names"
            hint="For files you will copy to a Windows or exFAT drive."
            checked={o.windowsFilenames}
            onChange={(windowsFilenames) => onChange({ windowsFilenames })}
          />
        )}
      </div>
    </>
  );
}

function NetworkTab({ options: o, onChange }: FormProps) {
  const chooseCookies = async () => {
    const file = await api.chooseFile('Choose a cookies.txt file');
    if (file) onChange({ cookiesFile: file });
  };
  return (
    <>
      <div className="grid">
        <TextField label="Speed limit" value={o.rateLimit} onChange={(rateLimit) => onChange({ rateLimit })} placeholder="No limit" hint="Per download, e.g. 2M or 500K" />
        <Field label="Parallel fragments" hint="For streams split into pieces. 1 to 16.">
          {(id) => (
            <input
              id={id}
              className="input"
              type="number"
              min={1}
              max={16}
              value={o.concurrentFragments}
              onChange={(e) => onChange({ concurrentFragments: Math.min(16, Math.max(1, Math.round(Number(e.target.value)) || 1)) })}
            />
          )}
        </Field>
        <TextField label="Retries" value={o.retries} onChange={(retries) => onChange({ retries })} placeholder="10" hint='A number, or "infinite"' />
        <TextField label="Wait between downloads" value={o.sleepInterval} onChange={(sleepInterval) => onChange({ sleepInterval })} placeholder="0" hint="Seconds. Helps with rate limits." />
        <TextField className="span-2" label="Proxy" mono value={o.proxy} onChange={(proxy) => onChange({ proxy })} placeholder="socks5://127.0.0.1:1080" />
        <Select
          label="Connection"
          value={o.forceIp}
          onChange={(forceIp) => onChange({ forceIp })}
          options={[
            { value: 'auto', label: 'Automatic' },
            { value: '4', label: 'IPv4 only' },
            { value: '6', label: 'IPv6 only' },
          ]}
        />
      </div>
      <div className="stack" style={{ gap: 10 }}>
        <span className="section-title">Cookies</span>
        <p className="muted">For videos that need you signed in: age-restricted, members-only or private.</p>
        <div className="grid">
          <Select
            label="Use the sign-in from"
            value={o.cookiesFromBrowser}
            onChange={(cookiesFromBrowser) => onChange({ cookiesFromBrowser })}
            options={[
              { value: '', label: 'None' },
              { value: 'chrome', label: 'Chrome' },
              { value: 'firefox', label: 'Firefox' },
              { value: 'safari', label: 'Safari' },
              { value: 'edge', label: 'Edge' },
              { value: 'brave', label: 'Brave' },
              { value: 'opera', label: 'Opera' },
              { value: 'vivaldi', label: 'Vivaldi' },
              { value: 'chromium', label: 'Chromium' },
            ]}
            hint={o.cookiesFromBrowser ? 'Your system may ask for permission to read the browser\u2019s cookies.' : undefined}
          />
          <TextField
            className="span-2"
            label="Or a cookies.txt file"
            value={o.cookiesFile}
            onChange={(cookiesFile) => onChange({ cookiesFile })}
            placeholder="None"
            trailing={
              <Button icon="folder" onClick={chooseCookies}>
                Choose
              </Button>
            }
          />
        </div>
      </div>
    </>
  );
}

function AdvancedTab({ options: o, onChange, url }: FormProps & { url?: string }) {
  const { toast } = useApp();
  const preview = commandPreview(o, url ?? '');
  return (
    <>
      <div className="stack" style={{ gap: 6 }}>
        <Toggle
          label="Record live streams from the beginning"
          hint="Otherwise a live stream is recorded from the moment the download starts."
          checked={o.liveFromStart}
          onChange={(liveFromStart) => onChange({ liveFromStart })}
        />
        <Toggle
          label="Never expand playlists"
          hint="When a link points at a video inside a playlist, take just that video."
          checked={o.noPlaylist}
          onChange={(noPlaylist) => onChange({ noPlaylist })}
        />
      </div>
      <div className="grid">
        <TextField
          label="Playlist items"
          mono
          value={o.playlistItems}
          onChange={(playlistItems) => onChange({ playlistItems })}
          placeholder="1-5,8,12-"
          hint="Only when a whole playlist link is downloaded as one job"
        />
      </div>
      <Field label="Extra yt-dlp arguments" hint="Added to the end of the command exactly as typed. Use quotes around values with spaces.">
        {(id) => (
          <textarea
            id={id}
            className="textarea mono"
            rows={2}
            spellCheck={false}
            value={o.extraArgs}
            placeholder='--match-filter "duration < 3600" --geo-bypass-country US'
            onChange={(e) => onChange({ extraArgs: e.target.value })}
          />
        )}
      </Field>
      <div className="field">
        <span className="field-label">Equivalent command</span>
        <div className="command">
          <Icon name="terminal" className="faint" />
          <code>{preview}</code>
          <IconButton
            icon="copy"
            label="Copy command"
            onClick={() => {
              void api.copyText(preview);
              toast('Command copied', 'ok');
            }}
          />
        </div>
      </div>
    </>
  );
}

type TabId = 'format' | 'exact' | 'subs' | 'extras' | 'output' | 'network' | 'advanced';

/** Every yt-dlp option, in tabs. `basics` adds mode, quality and container to the first tab. */
export function OptionsForm({ options, onChange, info, basics, url }: FormProps & { basics?: boolean; url?: string }) {
  const [tab, setTab] = useState<TabId>('format');
  const exactCount = (options.formatVideoId ? 1 : 0) + (options.formatAudioId ? 1 : 0);
  const tabs: { id: TabId; label: string; count?: number; hidden?: boolean }[] = [
    { id: 'format', label: basics ? 'Format' : 'Codecs' },
    { id: 'exact', label: 'Exact formats', count: exactCount, hidden: !info },
    { id: 'subs', label: 'Subtitles', count: options.subsEnabled ? 1 : 0 },
    { id: 'extras', label: 'Extras' },
    { id: 'output', label: 'Output' },
    { id: 'network', label: 'Network and cookies' },
    { id: 'advanced', label: 'Advanced' },
  ];
  const props = { options, onChange, info };
  return (
    <div className="options">
      <div className="tabs" role="tablist">
        {tabs
          .filter((t) => !t.hidden)
          .map((t) => (
            <button key={t.id} type="button" role="tab" className="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)}>
              {t.label}
              {!!t.count && <span className="tab-count">{t.count}</span>}
            </button>
          ))}
      </div>
      <div className="tab-panel" role="tabpanel">
        {tab === 'format' && <FormatTab {...props} basics={basics} />}
        {tab === 'exact' && <ExactFormatsTab {...props} />}
        {tab === 'subs' && <SubtitlesTab {...props} />}
        {tab === 'extras' && <ExtrasTab {...props} />}
        {tab === 'output' && <OutputTab {...props} />}
        {tab === 'network' && <NetworkTab {...props} />}
        {tab === 'advanced' && <AdvancedTab {...props} url={url} />}
      </div>
    </div>
  );
}
