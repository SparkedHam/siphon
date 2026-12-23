import { useState } from 'react';
import { applyPreset, normalizeOptions, presetOptionsFrom, summarizeOptions } from '../../../core/options';
import type { DownloadOptions, Preset } from '../../../core/types';
import { Icon } from '../components/Icon';
import { Button, Confirm, IconButton, Modal } from '../components/ui';
import { api, useApp } from '../state';
import { OptionsForm } from './OptionsForm';

interface Editing {
  id?: string;
  name: string;
  options: DownloadOptions;
}

/** A few words on what a preset adds beyond its headline format. */
function extras(o: DownloadOptions): string[] {
  const out: string[] = [];
  if (o.subsEnabled) out.push('subtitles');
  if (o.embedThumbnail) out.push('cover art');
  if (o.sponsorBlockMode === 'remove') out.push('sponsors cut');
  if (o.sponsorBlockMode === 'mark') out.push('sponsors marked');
  if (o.useArchive) out.push('skips repeats');
  if (o.rateLimit.trim()) out.push(`limit ${o.rateLimit.trim()}`);
  if (o.cookiesFromBrowser) out.push(`${o.cookiesFromBrowser} cookies`);
  if (o.extraArgs.trim()) out.push('extra arguments');
  return out;
}

export function Presets() {
  const { presets, settings, setPresets, updateSettings, setView, toast } = useApp();
  const [editing, setEditing] = useState<Editing | null>(null);
  const [deleting, setDeleting] = useState<Preset | null>(null);

  const full = (preset: Preset) => applyPreset(normalizeOptions(settings.defaults, settings.defaults.outputDir), preset);

  const save = async () => {
    if (!editing) return;
    setPresets(await api.savePreset({ id: editing.id, name: editing.name, options: presetOptionsFrom(editing.options) }));
    toast(`Saved preset “${editing.name.trim() || 'Untitled preset'}”`, 'ok');
    setEditing(null);
  };

  const use = async (preset: Preset) => {
    await updateSettings({ defaults: full(preset), lastPresetId: preset.id });
    toast(`New downloads will use “${preset.name}”`, 'ok');
    setView('downloads');
  };

  const row = (preset: Preset) => {
    const options = full(preset);
    const isCurrent = settings.lastPresetId === preset.id;
    return (
      <div className="item" key={preset.id}>
        <div className="thumb is-small" style={{ width: 44, aspectRatio: '1' }}>
          <Icon name={options.mode === 'audio' ? 'music' : 'film'} size={18} />
        </div>
        <div className="item-body">
          <span className="item-title ellipsis">{preset.name}</span>
          <div className="meta">
            <span>{summarizeOptions(options)}</span>
            {extras(options).map((e) => (
              <span key={e}>{e}</span>
            ))}
            {isCurrent && <span style={{ color: 'var(--accent)' }}>in use</span>}
          </div>
        </div>
        <div className="item-actions">
          <Button size="small" disabled={isCurrent} onClick={() => void use(preset)}>
            {isCurrent ? 'In use' : 'Use'}
          </Button>
          <IconButton
            icon="copy"
            label="Duplicate and edit"
            onClick={() => setEditing({ name: `${preset.name} copy`, options })}
          />
          {!preset.builtin && (
            <>
              <IconButton icon="sliders" label="Edit" onClick={() => setEditing({ id: preset.id, name: preset.name, options })} />
              <IconButton icon="trash" danger label="Delete" onClick={() => setDeleting(preset)} />
            </>
          )}
        </div>
      </div>
    );
  };

  const mine = presets.filter((p) => !p.builtin);
  const builtin = presets.filter((p) => p.builtin);

  return (
    <div className="view-inner">
      <div className="view-head">
        <div className="grow">
          <h1 className="view-title">Presets</h1>
          <p className="view-sub">Named sets of options you can apply to a download in one click.</p>
        </div>
        <Button
          variant="primary"
          icon="plus"
          onClick={() => setEditing({ name: '', options: normalizeOptions(settings.defaults, settings.defaults.outputDir) })}
        >
          New preset
        </Button>
      </div>

      <section className="stack" style={{ gap: 10 }}>
        <h2 className="section-title">Yours</h2>
        {mine.length ? (
          <div className="card list">{mine.map(row)}</div>
        ) : (
          <div className="card empty">
            <span className="empty-title">No presets of your own yet</span>
            <span>Make one here, or choose “Save current settings as a preset” while adding a download.</span>
          </div>
        )}
      </section>

      <section className="stack" style={{ gap: 10 }}>
        <h2 className="section-title">Built in</h2>
        <div className="card list">{builtin.map(row)}</div>
      </section>

      {editing && (
        <Modal
          title={editing.id ? 'Edit preset' : 'New preset'}
          onClose={() => setEditing(null)}
          footer={
            <>
              <Button onClick={() => setEditing(null)}>Cancel</Button>
              <Button variant="primary" disabled={!editing.name.trim()} onClick={() => void save()}>
                Save preset
              </Button>
            </>
          }
        >
          <div className="stack" style={{ gap: 16 }}>
            <label className="field">
              <span className="field-label">Name</span>
              <input
                className="input"
                autoFocus
                value={editing.name}
                placeholder={summarizeOptions(editing.options)}
                onChange={(e) => setEditing({ ...editing, name: e.target.value })}
              />
            </label>
            <div className="card" style={{ overflow: 'hidden' }}>
              <OptionsForm basics options={editing.options} onChange={(patch) => setEditing((cur) => (cur ? { ...cur, options: { ...cur.options, ...patch } } : cur))} />
            </div>
            <p className="faint">The download folder is not part of a preset; it stays whatever you last chose.</p>
          </div>
        </Modal>
      )}

      {deleting && (
        <Confirm
          title={`Delete “${deleting.name}”?`}
          body="Downloads already made with this preset are not affected."
          confirmLabel="Delete preset"
          onConfirm={async () => setPresets(await api.deletePreset(deleting.id))}
          onClose={() => setDeleting(null)}
        />
      )}
    </div>
  );
}
