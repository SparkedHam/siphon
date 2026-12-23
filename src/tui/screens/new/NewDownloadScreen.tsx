// The new-download flow: link, look-up, then either one video's choices or a playlist's
// entries. The options editor and the preset list open on top of whichever step asked.

import { useKeys } from '../../hooks/useKeys';
import path from 'node:path';
import { useEffect, useRef, useState } from 'react';
import { safeFolderName } from '../../../core/format';
import { applyPreset, summarizeOptions } from '../../../core/options';
import type { DownloadOptions, NewJob, Preset, ProbeResult } from '../../../core/types';
import { Picker, PICKER_HINTS } from '../../components/Dialogs';
import { Frame } from '../../components/Frame';
import { Line, seg } from '../../components/Line';
import { Spinner } from '../../components/Spinner';
import { useApp } from '../../context';
import { OptionsEditor } from '../../options/OptionsEditor';
import { plural, truncate, truncateMiddle } from '../../text';
import { FormatTable } from './FormatTable';
import { allPicked, PlaylistStep, type PlaylistPicks } from './PlaylistStep';
import { linksIn, UrlStep } from './UrlStep';
import { VideoStep } from './VideoStep';

type Step = 'url' | 'probing' | 'video' | 'formats' | 'playlist' | 'options' | 'preset';

export interface NewDownloadProps {
  urls?: string[];
  options?: DownloadOptions;
  presetName?: string;
}

function Probing({ url, onCancel }: { url: string; onCancel(): void }) {
  const { size } = useApp();
  useKeys((_input, key) => {
    if (key.escape) onCancel();
  });
  return (
    <Frame title="New download" hints={[{ keys: 'Esc', label: 'Cancel' }]}>
      <Line />
      <Spinner label="Looking up the link with yt-dlp..." />
      <Line segs={['  ', seg(truncateMiddle(url, size.width - 2), { dim: true })]} />
      <Line />
      <Line segs={[seg('  This usually takes a few seconds. Big playlists and channels take longer.', { dim: true })]} />
    </Frame>
  );
}

export function NewDownloadScreen({ urls, options: initialOptions, presetName: initialPreset }: NewDownloadProps) {
  const app = useApp();
  const { engine } = app;
  const { store, manager } = engine;
  const { width: cells, height } = app.size;

  const [text, setText] = useState((urls ?? []).join(' '));
  const [options, setOptions] = useState<DownloadOptions>(() => initialOptions ?? store.settings.defaults);
  const [presetName, setPresetName] = useState(initialPreset);
  const [step, setStep] = useState<Step>('url');
  const [returnTo, setReturnTo] = useState<Step>('url');
  const [probe, setProbe] = useState<ProbeResult | null>(null);
  const [probingUrl, setProbingUrl] = useState('');
  const [error, setError] = useState('');
  const [picks, setPicks] = useState<PlaylistPicks>(() => allPicked(0));
  // Where the cursor was on the video step, so coming back from options lands on the same row.
  const videoMemory = useRef<{ focus?: string }>({}).current;
  const controller = useRef<AbortController | null>(null);

  useEffect(() => () => controller.current?.abort(), []);

  const lookUp = (url: string, noPlaylist = false) => {
    controller.current?.abort();
    const current = new AbortController();
    controller.current = current;
    const cameFrom = step;
    setError('');
    setProbingUrl(url);
    setStep('probing');
    engine.probe(url, { noPlaylist, signal: current.signal, options }).then(
      (result) => {
        if (current.signal.aborted) return;
        if (result.kind === 'playlist' && noPlaylist) {
          setStep(cameFrom === 'playlist' ? 'playlist' : 'url');
          return app.notify('This link is only a playlist, with no single video in it.', 'warn');
        }
        setProbe(result);
        if (result.kind === 'video') {
          // Exact format ids belong to one video; never carry them over to another.
          setOptions((o) => ({ ...o, formatVideoId: '', formatAudioId: '', noPlaylist: noPlaylist ? true : o.noPlaylist }));
          videoMemory.focus = undefined;
          setStep('video');
        } else {
          setPicks(allPicked(result.entries.length));
          setStep('playlist');
        }
      },
      (failure: Error) => {
        if (current.signal.aborted) return;
        const reason = failure.message || 'yt-dlp gave no reason';
        const advice = /not installed/i.test(reason) ? ' Open Settings, then Tools, to download it.' : '';
        setError(`Could not look up the link: ${reason}${advice}`);
        setStep(cameFrom === 'playlist' ? 'playlist' : 'url');
      },
    );
  };

  const finish = (jobs: NewJob[]) => {
    manager.add(jobs);
    app.setTab('queue');
    const waiting = !app.binaries?.ytdlp.path ? ' They start once yt-dlp is installed.' : '';
    app.notify(`Added ${plural(jobs.length, 'download')} (${summarizeOptions(jobs[0].options)}).${waiting}`, 'ok');
  };

  const submitLinks = () => {
    const links = linksIn(text);
    if (!links.length) return setError(text.trim() ? 'That does not look like a link. A link starts with http:// or https://.' : 'Paste or type a link first.');
    if (links.length === 1) return lookUp(links[0]);
    finish(links.map((url) => ({ url, options, presetName })));
  };

  const open = (next: 'options' | 'preset' | 'formats') => {
    setReturnTo(step);
    setStep(next);
  };

  const choosePreset = (preset: Preset) => {
    setOptions((o) => applyPreset(o, preset));
    setPresetName(preset.name);
    store.updateSettings({ lastPresetId: preset.id });
    setStep(returnTo);
    app.notify(`Using preset "${preset.name}".`, 'ok');
  };

  if (step === 'probing') {
    return (
      <Probing
        url={probingUrl}
        onCancel={() => {
          controller.current?.abort();
          setStep(probe?.kind === 'playlist' && returnTo === 'playlist' ? 'playlist' : 'url');
        }}
      />
    );
  }

  if (step === 'options') {
    return (
      <OptionsEditor
        title="New download > Options"
        options={options}
        onChange={setOptions}
        onDone={() => setStep(returnTo)}
        url={probe?.kind === 'video' ? probe.url : linksIn(text)[0]}
        resetTo={() => store.settings.defaults}
        resetLabel="your default options"
      />
    );
  }

  if (step === 'preset') {
    const presets = store.listPresets();
    return (
      <Frame title="New download > Preset" hints={PICKER_HINTS}>
        <Line />
        <Picker
          title="Use a preset for this download"
          items={presets.map((p) => ({ value: p.id, label: truncate(p.name, 44), hint: p.builtin ? 'Built-in' : 'Yours' }))}
          selected={[presets.find((p) => p.name === presetName)?.id ?? store.settings.lastPresetId]}
          width={cells}
          height={height - 2}
          onPick={(id) => {
            const preset = presets.find((p) => p.id === id);
            if (preset) choosePreset(preset);
          }}
          onClose={() => setStep(returnTo)}
        />
      </Frame>
    );
  }

  if (step === 'video' && probe?.kind === 'video') {
    const info = probe;
    return (
      <VideoStep
        info={info}
        memory={videoMemory}
        options={options}
        presetName={presetName}
        onChange={setOptions}
        onBack={() => setStep('url')}
        onFormats={() => open('formats')}
        onOptions={() => open('options')}
        onPreset={() => open('preset')}
        onAdd={() => finish([{ url: info.url, title: info.title, uploader: info.uploader, duration: info.duration, thumbnail: info.thumbnail, options, presetName }])}
      />
    );
  }

  if (step === 'formats' && probe?.kind === 'video') {
    return <FormatTable info={probe} options={options} onChange={setOptions} onDone={() => setStep('video')} />;
  }

  if (step === 'playlist' && probe?.kind === 'playlist') {
    const playlist = probe;
    return (
      <PlaylistStep
        playlist={playlist}
        picks={picks}
        onPicks={setPicks}
        options={options}
        presetName={presetName}
        onBack={() => setStep('url')}
        onOptions={() => open('options')}
        onPreset={() => open('preset')}
        onJustThisVideo={() => {
          setReturnTo('playlist');
          lookUp(linksIn(text)[0] ?? playlist.url, true);
        }}
        onAdd={(selected, intoFolder) => {
          const outputDir = intoFolder ? path.join(options.outputDir, safeFolderName(playlist.title)) : options.outputDir;
          finish(
            selected.map((i) => {
              const entry = playlist.entries[i];
              return {
                url: entry.url,
                title: entry.title,
                duration: entry.duration,
                uploader: entry.uploader ?? playlist.uploader,
                thumbnail: entry.thumbnail,
                playlistTitle: playlist.title,
                presetName,
                options: { ...options, outputDir },
              };
            }),
          );
        }}
      />
    );
  }

  return (
    <UrlStep
      text={text}
      onText={(value) => {
        setText(value);
        if (error) setError('');
      }}
      options={options}
      presetName={presetName}
      error={error}
      onSubmit={submitLinks}
      onOptions={() => open('options')}
      onPreset={() => open('preset')}
      onBack={app.pop}
    />
  );
}
