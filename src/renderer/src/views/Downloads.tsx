import { useCallback, useEffect, useRef, useState } from 'react';
import { extractUrls } from '../../../core/format';
import { applyPreset } from '../../../core/options';
import type { DownloadOptions, NewJob, Preset } from '../../../core/types';
import { Icon } from '../components/Icon';
import { Button, Notice } from '../components/ui';
import { api, useApp } from '../state';
import { Composer, type Draft } from './Composer';
import { Queue } from './Queue';

type Lookup = { state: 'idle' } | { state: 'loading'; url: string; requestId: string } | { state: 'error'; url: string; message: string };

let requestCounter = 0;

/** Choices that belong to one video and must not leak into the next download. */
const perDownload: Partial<DownloadOptions> = { formatVideoId: '', formatAudioId: '', timeStart: '', timeEnd: '', playlistItems: '' };

export function Downloads({ incoming, onIncomingHandled }: { incoming: string[] | null; onIncomingHandled: () => void }) {
  const { composer, setComposer, binaries, updateSettings, toast, setView, platform } = useApp();
  const { options, presetId } = composer;
  const optionsRef = useRef(options);
  optionsRef.current = options;
  const setOptions = useCallback(
    (patch: Partial<DownloadOptions>) => setComposer({ options: { ...optionsRef.current, ...patch } }),
    [setComposer],
  );
  const [text, setText] = useState('');
  const [lookup, setLookup] = useState<Lookup>({ state: 'idle' });
  const [draft, setDraft] = useState<Draft | null>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const lookupRef = useRef(lookup);
  lookupRef.current = lookup;

  const ready = !!binaries?.ytdlp.path;
  const mod = platform === 'darwin' ? '⌘' : 'Ctrl';

  const cancelLookup = useCallback(() => {
    const current = lookupRef.current;
    if (current.state === 'loading') void api.cancelProbe(current.requestId);
    setLookup({ state: 'idle' });
  }, []);

  const fetchUrl = useCallback(
    async (url: string, noPlaylist = false, fromPlaylist?: string) => {
      const current = lookupRef.current;
      if (current.state === 'loading') void api.cancelProbe(current.requestId);
      const requestId = `probe-${++requestCounter}`;
      setDraft(null);
      setLookup({ state: 'loading', url, requestId });
      const result = await api.probe({
        requestId,
        url,
        noPlaylist: noPlaylist || options.noPlaylist,
        options: { cookiesFromBrowser: options.cookiesFromBrowser, cookiesFile: options.cookiesFile, proxy: options.proxy, forceIp: options.forceIp },
      });
      // A newer lookup, or a cancel, has replaced this one.
      const now = lookupRef.current;
      if (now.state !== 'loading' || now.requestId !== requestId) return;
      if (!result.ok) {
        setLookup({ state: 'error', url, message: result.error });
        return;
      }
      setLookup({ state: 'idle' });
      setOptions(perDownload);
      setDraft(result.value.kind === 'video' ? { kind: 'video', url, info: result.value, fromPlaylist } : { kind: 'playlist', url, info: result.value });
    },
    [options.noPlaylist, options.cookiesFromBrowser, options.cookiesFile, options.proxy, options.forceIp, setOptions],
  );

  const submitText = useCallback(
    (raw: string) => {
      const urls = extractUrls(raw);
      setView('downloads');
      if (!urls.length) {
        setLookup({ state: 'error', url: raw.trim(), message: 'No link found. A link starts with http:// or https://.' });
        return;
      }
      if (urls.length === 1) {
        setText(urls[0]);
        void fetchUrl(urls[0]);
      } else {
        cancelLookup();
        setText('');
        setOptions(perDownload);
        setDraft({ kind: 'batch', urls });
      }
    },
    [fetchUrl, cancelLookup, setOptions, setView],
  );

  // Links handed over from outside: the clipboard toast, a second app launch, a drop.
  useEffect(() => {
    if (incoming?.length) {
      submitText(incoming.join('\n'));
      onIncomingHandled();
    }
  }, [incoming, submitText, onIncomingHandled]);

  // Paste anywhere on the page goes to the link box; so does the focus shortcut.
  useEffect(() => {
    const onPaste = (event: ClipboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && target !== input.current && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return;
      const pasted = event.clipboardData?.getData('text') ?? '';
      if (!extractUrls(pasted).length) return;
      event.preventDefault();
      submitText(pasted);
    };
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'l') {
        event.preventDefault();
        input.current?.focus();
        input.current?.select();
      }
    };
    window.addEventListener('paste', onPaste);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('paste', onPaste);
      window.removeEventListener('keydown', onKey);
    };
  }, [submitText]);

  const discard = () => {
    setDraft(null);
    setText('');
    input.current?.focus();
  };

  const changeOptions = (patch: Partial<DownloadOptions>) => {
    // Editing by hand means the settings no longer match the preset, except for the folder.
    const drifted = Object.keys(patch).some((k) => k !== 'outputDir' && !(k in perDownload));
    setComposer({ options: { ...options, ...patch }, ...(drifted ? { presetId: '' } : {}) });
  };

  const choosePreset = (preset: Preset | null) => {
    setComposer({ presetId: preset?.id ?? '', options: preset ? applyPreset(options, preset) : options });
  };

  const start = async (jobs: NewJob[]) => {
    if (!jobs.length) return;
    await api.addJobs(jobs);
    // Remember these choices as the starting point for the next download.
    await updateSettings({ defaults: { ...options, ...perDownload }, lastPresetId: presetId });
    toast(jobs.length === 1 ? 'Added to the queue' : `Added ${jobs.length} downloads to the queue`, 'ok');
    setDraft(null);
    setText('');
  };

  const pasteFromClipboard = async () => {
    const clip = await api.readClipboard();
    if (extractUrls(clip).length) submitText(clip);
    else toast('The clipboard does not contain a link.', 'error');
  };

  return (
    <div className="view-inner">
      {!ready && (
        <Notice
          kind="warn"
          title="yt-dlp is not installed yet"
          action={
            <Button size="small" variant="primary" onClick={() => setView('settings')}>
              Set up tools
            </Button>
          }
        >
          Siphon needs yt-dlp to look up and download videos. It can download it for you.
        </Notice>
      )}

      <div className="stack" style={{ gap: 8 }}>
        <form
          className="urlbar"
          onSubmit={(e) => {
            e.preventDefault();
            submitText(text);
          }}
        >
          <span className="urlbar-icon">
            <Icon name="link" size={18} />
          </span>
          <textarea
            ref={input}
            rows={1}
            autoFocus
            value={text}
            spellCheck={false}
            aria-label="Video, playlist or channel link"
            placeholder="Paste a video, playlist or channel link"
            onChange={(e) => {
              setText(e.target.value);
              if (lookup.state === 'error') setLookup({ state: 'idle' });
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                submitText(text);
              } else if (e.key === 'Escape' && lookup.state === 'loading') {
                cancelLookup();
              }
            }}
            onPaste={(e) => {
              const pasted = e.clipboardData.getData('text');
              if (extractUrls(pasted).length) {
                e.preventDefault();
                e.stopPropagation();
                submitText(pasted);
              }
            }}
          />
          {lookup.state === 'loading' ? (
            <Button size="large" onClick={cancelLookup}>
              <Icon name="spinner" />
              Cancel
            </Button>
          ) : (
            <>
              {!text && (
                <Button size="large" variant="ghost" icon="paste" onClick={pasteFromClipboard}>
                  Paste
                </Button>
              )}
              <Button size="large" variant="primary" type="submit" disabled={!text.trim() || !ready}>
                Fetch
              </Button>
            </>
          )}
        </form>
        <div className="urlbar-hint">
          {lookup.state === 'loading' ? (
            <span role="status">Looking up the link. Large playlists and channels can take a minute.</span>
          ) : (
            <>
              <span>Paste several links at once to queue them together.</span>
              <span className="grow" />
              <span>
                <span className="kbd">{mod}</span> <span className="kbd">V</span> anywhere to add
              </span>
            </>
          )}
        </div>
      </div>

      {lookup.state === 'error' && (
        <Notice
          kind="error"
          title="Could not read that link"
          action={
            extractUrls(lookup.url).length > 0 && (
              <Button size="small" icon="retry" onClick={() => void fetchUrl(lookup.url)}>
                Try again
              </Button>
            )
          }
        >
          {lookup.message}
        </Notice>
      )}

      {draft && (
        <Composer
          key={draft.kind === 'batch' ? 'batch' : `${draft.kind}:${draft.info.id}`}
          draft={draft}
          options={options}
          presetId={presetId}
          onOptions={changeOptions}
          onPreset={choosePreset}
          onSubmit={(jobs) => void start(jobs)}
          onCancel={discard}
          onJustThisVideo={() => draft.kind === 'playlist' && void fetchUrl(draft.url, true, draft.info.title)}
          onRemoveBatchUrl={(url) => {
            if (draft.kind !== 'batch') return;
            const urls = draft.urls.filter((u) => u !== url);
            setDraft(urls.length ? { kind: 'batch', urls } : null);
          }}
        />
      )}

      <Queue />
    </div>
  );
}
