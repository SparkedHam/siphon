import { useMemo, useState } from 'react';
import { formatBytes, formatDuration, safeFolderName } from '../../../core/format';
import { presetOptionsFrom, summarizeOptions } from '../../../core/options';
import type { DownloadOptions, NewJob, PlaylistInfo, Preset, VideoInfo } from '../../../core/types';
import { Icon } from '../components/Icon';
import { Button, Field, IconButton, Modal, Notice, Thumb, Toggle } from '../components/ui';
import { estimateSize, joinPath, shortPath } from '../lib/estimate';
import { api, useApp } from '../state';
import { Basics, OptionsForm } from './OptionsForm';

export type Draft =
  | { kind: 'video'; url: string; info: VideoInfo; fromPlaylist?: string }
  | { kind: 'playlist'; url: string; info: PlaylistInfo }
  | { kind: 'batch'; urls: string[] };

interface ComposerProps {
  draft: Draft;
  options: DownloadOptions;
  presetId: string;
  onOptions(patch: Partial<DownloadOptions>): void;
  onPreset(preset: Preset | null): void;
  onSubmit(jobs: NewJob[]): void;
  onCancel(): void;
  onJustThisVideo(): void;
  onRemoveBatchUrl(url: string): void;
}

function PresetPicker({ presetId, onPreset, options }: Pick<ComposerProps, 'presetId' | 'onPreset' | 'options'>) {
  const { presets, setPresets, toast } = useApp();
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState('');
  const builtin = presets.filter((p) => p.builtin);
  const mine = presets.filter((p) => !p.builtin);

  const save = async () => {
    const next = await api.savePreset({ name, options: presetOptionsFrom(options) });
    setPresets(next);
    const created = next.find((p) => p.name === (name.trim() || 'Untitled preset') && !p.builtin);
    if (created) onPreset(created);
    toast(`Saved preset "${name.trim() || 'Untitled preset'}"`, 'ok');
    setNaming(false);
    setName('');
  };

  return (
    <Field label="Preset">
      {(id) => (
        <>
          <select
            id={id}
            className="select"
            value={presetId}
            onChange={(e) => {
              if (e.target.value === '__save') return setNaming(true);
              onPreset(presets.find((p) => p.id === e.target.value) ?? null);
            }}
          >
            <option value="">Custom</option>
            <optgroup label="Built in">
              {builtin.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </optgroup>
            {mine.length > 0 && (
              <optgroup label="Yours">
                {mine.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </optgroup>
            )}
            <option value="__save">Save current settings as a preset…</option>
          </select>
          {naming && (
            <Modal
              narrow
              title="Save as preset"
              onClose={() => setNaming(false)}
              footer={
                <>
                  <Button onClick={() => setNaming(false)}>Cancel</Button>
                  <Button variant="primary" disabled={!name.trim()} onClick={save}>
                    Save preset
                  </Button>
                </>
              }
            >
              <form
                className="stack"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (name.trim()) void save();
                }}
              >
                <label className="field">
                  <span className="field-label">Name</span>
                  <input className="input" autoFocus value={name} placeholder={summarizeOptions(options)} onChange={(e) => setName(e.target.value)} />
                </label>
                <p className="muted">Saves every option except the download folder and anything specific to this one video.</p>
              </form>
            </Modal>
          )}
        </>
      )}
    </Field>
  );
}

function PlaylistBody({
  info,
  selected,
  setSelected,
}: {
  info: PlaylistInfo;
  selected: Set<number>;
  setSelected: (next: Set<number>) => void;
}) {
  const [filter, setFilter] = useState('');
  const [anchor, setAnchor] = useState<number | null>(null);
  const shown = useMemo(() => {
    const q = filter.trim().toLowerCase();
    return q ? info.entries.filter((e) => e.title.toLowerCase().includes(q) || (e.uploader ?? '').toLowerCase().includes(q)) : info.entries;
  }, [info.entries, filter]);

  const toggle = (index: number, shift: boolean) => {
    const next = new Set(selected);
    const turnOn = !next.has(index);
    if (shift && anchor != null) {
      // Shift-click fills the range between the last click and this one.
      const [from, to] = anchor < index ? [anchor, index] : [index, anchor];
      for (const e of shown) if (e.index >= from && e.index <= to) turnOn ? next.add(e.index) : next.delete(e.index);
    } else if (turnOn) next.add(index);
    else next.delete(index);
    setAnchor(index);
    setSelected(next);
  };
  const setShown = (on: boolean) => {
    const next = new Set(selected);
    for (const e of shown) on ? next.add(e.index) : next.delete(e.index);
    setSelected(next);
  };

  return (
    <>
      <div className="row" style={{ padding: '0 18px 12px' }}>
        <div className="grow" style={{ position: 'relative' }}>
          <input className="input" type="search" placeholder="Filter by title" value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="Filter playlist" />
        </div>
        <Button size="small" onClick={() => setShown(true)}>
          Select all
        </Button>
        <Button size="small" onClick={() => setShown(false)}>
          Select none
        </Button>
      </div>
      <div className="playlist" role="group" aria-label="Playlist items">
        {shown.map((e) => (
          <label key={e.index} className="playlist-row">
            <input
              type="checkbox"
              checked={selected.has(e.index)}
              onChange={() => undefined}
              onClick={(event) => toggle(e.index, event.shiftKey)}
            />
            <span className="playlist-index">{e.index}</span>
            <span className="grow ellipsis">{e.title}</span>
            {e.uploader && e.uploader !== info.uploader && <span className="faint ellipsis" style={{ maxWidth: 160 }}>{e.uploader}</span>}
            <span className="faint tnum">{formatDuration(e.duration)}</span>
          </label>
        ))}
        {!shown.length && <div className="empty">No items match “{filter}”.</div>}
      </div>
    </>
  );
}

export function Composer({ draft, options, presetId, onOptions, onPreset, onSubmit, onCancel, onJustThisVideo, onRemoveBatchUrl }: ComposerProps) {
  const { presets, platform } = useApp();
  const [expanded, setExpanded] = useState(false);
  const [selected, setSelected] = useState<Set<number>>(() => new Set(draft.kind === 'playlist' ? draft.info.entries.map((e) => e.index) : []));
  const [subfolder, setSubfolder] = useState(true);
  const [numbered, setNumbered] = useState(false);

  const info = draft.kind === 'video' ? draft.info : undefined;
  const presetName = presets.find((p) => p.id === presetId)?.name;
  const estimate = info ? estimateSize(info, options) : null;
  const count = draft.kind === 'video' ? 1 : draft.kind === 'playlist' ? selected.size : draft.urls.length;

  const chooseFolder = async () => {
    const dir = await api.chooseFolder(options.outputDir);
    if (dir) onOptions({ outputDir: dir });
  };

  const submit = () => {
    const summary = summarizeOptions(options);
    if (draft.kind === 'video') {
      const { info: v } = draft;
      onSubmit([{ url: v.url, title: v.title, thumbnail: v.thumbnail, uploader: v.uploader, duration: v.duration, options, summary, presetName }]);
    } else if (draft.kind === 'playlist') {
      const { info: p } = draft;
      const outputDir = subfolder ? joinPath(options.outputDir, safeFolderName(p.title), platform) : options.outputDir;
      const width = String(p.entries.length).length;
      onSubmit(
        p.entries
          .filter((e) => selected.has(e.index))
          .map((e) => ({
            url: e.url,
            title: e.title,
            thumbnail: e.thumbnail,
            uploader: e.uploader ?? p.uploader,
            duration: e.duration,
            playlistTitle: p.title,
            summary,
            presetName,
            options: {
              ...options,
              outputDir,
              // Each entry is its own job, so yt-dlp's playlist_index is not available; number here.
              filenameTemplate: numbered ? `${String(e.index).padStart(Math.max(2, width), '0')} - ${options.filenameTemplate}` : options.filenameTemplate,
              formatVideoId: '',
              formatAudioId: '',
              noPlaylist: true,
            },
          })),
      );
    } else {
      onSubmit(draft.urls.map((url) => ({ url, options: { ...options, formatVideoId: '', formatAudioId: '' }, summary, presetName })));
    }
  };

  return (
    <section className="card composer" aria-label="New download">
      {draft.kind === 'video' && (
        <div className="composer-head">
          <Thumb src={draft.info.thumbnail} duration={formatDuration(draft.info.duration)} icon={options.mode === 'audio' ? 'music' : 'film'} />
          <div className="grow stack" style={{ gap: 6 }}>
            <h2 className="composer-title selectable">{draft.info.title}</h2>
            <div className="meta">
              {draft.info.uploader && <span>{draft.info.uploader}</span>}
              {draft.info.extractor && <span>{draft.info.extractor}</span>}
              {draft.info.heights[0] && <span>up to {draft.info.heights[0]}p</span>}
              {draft.info.isLive && <span>live now</span>}
            </div>
            {draft.fromPlaylist && (
              <p className="faint">
                Taken on its own from “{draft.fromPlaylist}”.
              </p>
            )}
          </div>
          <IconButton icon="x" label="Discard" onClick={onCancel} />
        </div>
      )}

      {draft.kind === 'playlist' && (
        <>
          <div className="composer-head">
            <div className="thumb is-small">
              <Icon name="list" size={22} />
            </div>
            <div className="grow stack" style={{ gap: 6 }}>
              <h2 className="composer-title selectable">{draft.info.title}</h2>
              <div className="meta">
                {draft.info.uploader && <span>{draft.info.uploader}</span>}
                <span>
                  {draft.info.entries.length} {draft.info.entries.length === 1 ? 'item' : 'items'}
                </span>
                <span>{selected.size} selected</span>
              </div>
              {/[?&]v=|youtu\.be\//.test(draft.url) && (
                <p>
                  <button type="button" className="link" onClick={onJustThisVideo}>
                    I only want the one video from this link
                  </button>
                </p>
              )}
            </div>
            <IconButton icon="x" label="Discard" onClick={onCancel} />
          </div>
          {draft.info.entries.length ? (
            <PlaylistBody info={draft.info} selected={selected} setSelected={setSelected} />
          ) : (
            <div style={{ padding: '0 18px 18px' }}>
              <Notice kind="warn" title="This playlist came back empty">
                It may be private, or the site may want you signed in. Try setting a browser under Network and cookies.
              </Notice>
            </div>
          )}
          <div className="row-wrap" style={{ padding: '12px 18px', gap: '6px 28px' }}>
            <Toggle label={`Save into a folder named “${safeFolderName(draft.info.title)}”`} checked={subfolder} onChange={setSubfolder} />
            <Toggle label="Number the files in playlist order" checked={numbered} onChange={setNumbered} />
          </div>
        </>
      )}

      {draft.kind === 'batch' && (
        <>
          <div className="composer-head">
            <div className="thumb is-small">
              <Icon name="link" size={22} />
            </div>
            <div className="grow stack" style={{ gap: 6 }}>
              <h2 className="composer-title">{draft.urls.length} links</h2>
              <p className="muted">All of them download with the settings below. Titles appear as each one starts.</p>
            </div>
            <IconButton icon="x" label="Discard" onClick={onCancel} />
          </div>
          <div className="playlist">
            {draft.urls.map((url, i) => (
              <div key={url} className="playlist-row" style={{ cursor: 'default' }}>
                <span className="playlist-index">{i + 1}</span>
                <span className="grow ellipsis mono selectable">{url}</span>
                <IconButton icon="x" label="Remove this link" onClick={() => onRemoveBatchUrl(url)} />
              </div>
            ))}
          </div>
          <div style={{ height: 16 }} />
        </>
      )}

      <div className="quick">
        <PresetPicker presetId={presetId} onPreset={onPreset} options={options} />
        <Basics options={options} onChange={onOptions} info={info} />
      </div>

      <button type="button" className="disclosure" aria-expanded={expanded} onClick={() => setExpanded((v) => !v)}>
        <Icon name="chevron" size={14} />
        All options
        <span className="faint" style={{ fontWeight: 400 }}>
          codecs, subtitles, trimming, SponsorBlock, cookies and more
        </span>
      </button>
      {expanded && <OptionsForm options={options} onChange={onOptions} info={info} url={draft.kind === 'batch' ? draft.urls[0] : draft.url} />}

      <div className="composer-foot">
        <button type="button" className="folder-btn" onClick={chooseFolder} title={`Save to ${options.outputDir}. Click to change.`}>
          <Icon name="folder" />
          <span className="ellipsis">{shortPath(options.outputDir) || 'Choose a folder'}</span>
        </button>
        <span className="grow" />
        {estimate != null && <span className="muted tnum">about {formatBytes(estimate)}</span>}
        <Button onClick={onCancel}>Cancel</Button>
        <Button variant="primary" icon="download" disabled={count === 0 || !options.outputDir} onClick={submit}>
          {count > 1 ? `Download ${count} items` : 'Download'}
        </Button>
      </div>
    </section>
  );
}
