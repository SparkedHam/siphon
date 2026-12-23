// Selection and scrolling for a list: the window follows the selected row.

import type { Key } from 'ink';
import { useRef, useState } from 'react';

export interface ListNav {
  index: number;
  /** Index of the first visible row. */
  offset: number;
  setIndex(index: number): void;
  /** Handles movement keys. Returns true when the key was used. */
  handle(input: string, key: Key, opts?: { letters?: boolean }): boolean;
}

export function clampOffset(offset: number, index: number, count: number, page: number): number {
  let next = offset;
  if (index < next) next = index;
  if (index >= next + page) next = index - page + 1;
  return Math.max(0, Math.min(next, Math.max(0, count - page)));
}

/** Maps a key to a new index, or null when the key is not a movement key. */
export function moveIndex(index: number, count: number, page: number, input: string, key: Key, letters = true): number | null {
  const last = Math.max(0, count - 1);
  const clamp = (n: number) => Math.max(0, Math.min(last, n));
  if (key.upArrow || (letters && input === 'k')) return clamp(index - 1);
  if (key.downArrow || (letters && input === 'j')) return clamp(index + 1);
  if (key.pageUp || (key.ctrl && input === 'b')) return clamp(index - page);
  if (key.pageDown || (key.ctrl && input === 'f')) return clamp(index + page);
  if (key.home || (letters && input === 'g')) return 0;
  if (key.end || (letters && input === 'G')) return last;
  return null;
}

export function useListNav(count: number, page: number, initial = 0): ListNav {
  const [raw, setRaw] = useState(initial);
  const offsetRef = useRef(0);
  const size = Math.max(1, page);
  const index = count === 0 ? 0 : Math.max(0, Math.min(raw, count - 1));
  offsetRef.current = clampOffset(offsetRef.current, index, count, size);

  return {
    index,
    offset: offsetRef.current,
    setIndex: setRaw,
    handle(input, key, opts) {
      const next = moveIndex(index, count, size, input, key, opts?.letters !== false);
      if (next == null) return false;
      // A page key moves the window by a page too, so the view really turns over.
      if (key.pageDown || key.pageUp || (key.ctrl && (input === 'f' || input === 'b'))) {
        offsetRef.current = clampOffset(offsetRef.current + (next - index), next, count, size);
      }
      setRaw(next);
      return true;
    },
  };
}
