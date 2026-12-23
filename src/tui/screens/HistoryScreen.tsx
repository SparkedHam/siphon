// Everything that finished, newest first, with a filter.

import { useKeys } from '../hooks/useKeys';
import { Box } from 'ink';
import { useState } from 'react';
import { formatBytes, formatRelativeTime } from '../../core/format';
import type { HistoryEntry } from '../../core/types';
import { Confirm, CONFIRM_HINTS } from '../components/Dialogs';
import { Frame, type Hint } from '../components/Frame';
import { Line, seg, spread } from '../components/Line';
import { TextInput } from '../components/TextInput';
import { useApp } from '../context';
import { useListNav } from '../hooks/useListNav';
import { handleTabKey, homeDir, TAB_HINTS } from '../keys';
import { clean, fitRight, plural, tildify, truncate, truncateMiddle } from '../text';
import { colors, glyph } from '../theme';

/** Every word of the query has to appear somewhere in the entry. */
export function filterHistory(entries: HistoryEntry[], query: string): HistoryEntry[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return entries;
  return entries.filter((e) => {
    const haystack = [e.title, e.uploader, e.url, e.filePath, e.playlistTitle, e.summary, e.presetName].filter(Boolean).join('\n').toLowerCase();
    return words.every((w) => haystack.includes(w));
  });
}

export function HistoryScreen() {
  const app = useApp();
  const { store, manager } = app.engine;
  const { width: cells, height } = app.size;
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [, setTick] = useState(0);

  const all = store.listHistory();
  const entries = filterHistory(all, query);
  const page = Math.max(1, Math.floor((height - 2) / 2));
  const nav = useListNav(entries.length, page);
  const entry = entries[nav.index] as HistoryEntry | undefined;

  const again = (e: HistoryEntry) => {
    manager.add([
      { url: e.url, title: e.title, uploader: e.uploader, duration: e.duration, thumbnail: e.thumbnail, playlistTitle: e.playlistTitle, presetName: e.presetName, options: e.options },
    ]);
    app.setTab('queue');
    app.notify(`Added "${truncate(clean(e.title) || e.url, 40)}" to the queue again.`, 'ok');
  };

  useKeys(
    (input, key) => {
      if (handleTabKey(app, input, key)) return;
      if (nav.handle(input, key)) return;
      if (input === '/') return setSearching(true);
      if (key.escape) {
        if (query) return setQuery('');
        return app.setTab('queue');
      }
      if (input === 'X') {
        if (all.length) setConfirmClear(true);
        return;
      }
      if (!entry) return;
      if (key.return || input === 'd') return again(entry);
      if (input === 'x' || key.delete) {
        store.removeHistory([entry.id]);
        setTick((t) => t + 1);
        return app.notify('Removed from history. The file was not touched.');
      }
    },
    { isActive: !confirmClear && !searching },
  );

  if (confirmClear) {
    return (
      <Frame hints={CONFIRM_HINTS}>
        <Line />
        <Confirm
          title="Clear all history?"
          detail={`This forgets ${plural(all.length, 'finished download')}. The downloaded files stay where they are.`}
          width={cells}
          onNo={() => setConfirmClear(false)}
          onYes={() => {
            store.clearHistory();
            setQuery('');
            setConfirmClear(false);
            app.notify('History cleared.');
          }}
        />
      </Frame>
    );
  }

  const hints: Hint[] = searching
    ? [
        { keys: 'Type', label: 'Filter' },
        { keys: 'Up/Down', label: 'Move' },
        { keys: 'Enter', label: 'Keep filter' },
        { keys: 'Esc', label: 'Clear filter' },
      ]
    : [
        ...(entry ? [{ keys: 'Enter', label: 'Download again' }, { keys: 'x', label: 'Remove entry' }] : []),
        { keys: '/', label: 'Search' },
        ...(query ? [{ keys: 'Esc', label: 'Clear filter' }] : []),
        ...(all.length ? [{ keys: 'X', label: 'Clear all' }] : []),
        { keys: 'n', label: 'New download' },
        ...TAB_HINTS,
      ];

  const count = query ? `${entries.length} of ${all.length}` : plural(all.length, 'download');
  const visible = entries.slice(nav.offset, nav.offset + page);
  const now = Date.now();

  return (
    <Frame hints={hints}>
      <Box height={1} flexShrink={0}>
        <Line segs={[seg('Search: ', { bold: searching, color: searching ? colors.accent : undefined, dim: !searching })]} />
        <Box width={Math.max(10, cells - 8 - count.length - 2)}>
          <TextInput
            value={query}
            onChange={(value) => {
              setQuery(value);
              nav.setIndex(0);
            }}
            isActive={searching}
            width={Math.max(10, cells - 8 - count.length - 2)}
            placeholder={searching ? 'title, uploader, link or file name' : 'press / to filter'}
            onKey={(input, key) => void nav.handle(input, key, { letters: false })}
            onSubmit={() => setSearching(false)}
            onCancel={() => {
              setQuery('');
              setSearching(false);
            }}
          />
        </Box>
        <Line segs={[seg(fitRight(count, count.length + 2), { dim: true })]} />
      </Box>
      <Line segs={[seg(glyph.rule.repeat(cells), { dim: true })]} />
      {!entries.length ? (
        <>
          <Line />
          <Line segs={[' ', all.length ? `Nothing in history matches "${truncate(query, 30)}". Press Esc to clear the filter.` : 'No finished downloads yet. They show up here once a download completes.']} />
        </>
      ) : (
        visible.flatMap((e, i) => {
          const active = nav.offset + i === nav.index;
          const right = [e.summary ?? '', formatBytes(e.bytes), formatRelativeTime(e.finishedAt, now)].filter(Boolean).join(`  ${glyph.dot}  `);
          const rightCells = Math.min(right.length, Math.floor(cells * 0.55));
          const title = truncate(clean(e.title) || e.url, Math.max(8, cells - 2 - rightCells - 2));
          const where = e.filePath ? tildify(e.filePath, homeDir) : e.url;
          return [
            <Line key={`${e.id}-1`} segs={spread([seg(active ? `${glyph.marker} ` : '  ', { color: colors.accent, bold: true }), seg(title, { bold: active })], [seg(truncate(right, rightCells), { dim: !active })], cells)} />,
            <Line key={`${e.id}-2`} segs={['  ', seg(truncateMiddle(where, cells - 2), { dim: true })]} />,
          ];
        })
      )}
    </Frame>
  );
}
