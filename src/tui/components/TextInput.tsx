// A single-line text field: cursor movement, word and line deletion, paste, and sideways
// scrolling when the text is longer than the box.

import { useKeys, usePasted } from '../hooks/useKeys';
import { Text, type Key } from 'ink';
import { useRef, useState } from 'react';
import { ELLIPSIS, graphemes, truncate, width } from '../text';
import { glyph, plainText } from '../theme';

export interface TextInputProps {
  value: string;
  onChange(value: string): void;
  onSubmit?(value: string): void;
  onCancel?(): void;
  /** Keys the field has no use for: up, down, Tab, and Ctrl combinations it does not know. */
  onKey?(input: string, key: Key): void;
  isActive?: boolean;
  /** Cells available, including the one the cursor sits in. */
  width: number;
  placeholder?: string;
}

/** Pasted text may span lines; a field holds one line, so line breaks become spaces. */
export function singleLine(text: string): string {
  return text
    // eslint-disable-next-line no-control-regex
    .replace(/\u001b\[[0-9;?]*[ -/]*[@-~]/g, '')
    .replace(/[\r\n\t]+/g, ' ')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f-\u009f]/g, '');
}

const isWordChar = (g: string) => /[\p{L}\p{N}_]/u.test(g);

export function wordLeft(parts: string[], cursor: number): number {
  let i = cursor;
  while (i > 0 && !isWordChar(parts[i - 1])) i--;
  while (i > 0 && isWordChar(parts[i - 1])) i--;
  return i;
}

export function wordRight(parts: string[], cursor: number): number {
  let i = cursor;
  while (i < parts.length && !isWordChar(parts[i])) i++;
  while (i < parts.length && isWordChar(parts[i])) i++;
  return i;
}

/** Which slice of the text to show so the cursor stays inside a box `cells` wide. */
export function viewport(parts: string[], cursor: number, scroll: number, cells: number): number {
  let start = Math.min(scroll, cursor);
  const room = () => cells - 1 - (start > 0 ? 1 : 0);
  while (start < cursor && width(parts.slice(start, cursor).join('')) > room()) start++;
  return start;
}

export function TextInput({ value, onChange, onSubmit, onCancel, onKey, isActive = true, width: cells, placeholder }: TextInputProps) {
  const state = useRef({ value, cursor: graphemes(value).length, scroll: 0 });
  // The value was replaced from outside (cleared, or filled from the clipboard): cursor to the end.
  if (state.current.value !== value) state.current = { value, cursor: graphemes(value).length, scroll: 0 };
  const [, redraw] = useState(0);

  const apply = (parts: string[], cursor: number) => {
    const next = parts.join('');
    const changed = next !== state.current.value;
    state.current = { ...state.current, value: next, cursor: Math.max(0, Math.min(parts.length, cursor)) };
    redraw((n) => n + 1);
    if (changed) onChange(next);
  };

  const insert = (text: string) => {
    const added = graphemes(singleLine(text));
    if (!added.length) return;
    const parts = graphemes(state.current.value);
    const { cursor } = state.current;
    apply([...parts.slice(0, cursor), ...added, ...parts.slice(cursor)], cursor + added.length);
  };

  useKeys(
    (input, key) => {
      const parts = graphemes(state.current.value);
      const { cursor } = state.current;
      if (key.return) return onSubmit?.(state.current.value);
      if (key.escape) return onCancel?.();
      if (key.leftArrow) return apply(parts, key.ctrl || key.meta ? wordLeft(parts, cursor) : cursor - 1);
      if (key.rightArrow) return apply(parts, key.ctrl || key.meta ? wordRight(parts, cursor) : cursor + 1);
      if (key.home || (key.ctrl && input === 'a')) return apply(parts, 0);
      if (key.end || (key.ctrl && input === 'e')) return apply(parts, parts.length);
      if ((key.backspace && key.meta) || (key.ctrl && input === 'w')) {
        const start = wordLeft(parts, cursor);
        return apply([...parts.slice(0, start), ...parts.slice(cursor)], start);
      }
      if (key.backspace) {
        if (cursor === 0) return;
        return apply([...parts.slice(0, cursor - 1), ...parts.slice(cursor)], cursor - 1);
      }
      if (key.delete || (key.ctrl && input === 'd')) {
        return apply([...parts.slice(0, cursor), ...parts.slice(cursor + 1)], cursor);
      }
      if (key.ctrl && input === 'u') return apply(parts.slice(cursor), 0);
      if (key.ctrl && input === 'k') return apply(parts.slice(0, cursor), cursor);
      if (key.meta && input === 'b') return apply(parts, wordLeft(parts, cursor));
      if (key.meta && input === 'f') return apply(parts, wordRight(parts, cursor));
      if (key.upArrow || key.downArrow || key.tab || key.pageUp || key.pageDown || key.ctrl || key.meta) {
        return onKey?.(input, key);
      }
      if (input) insert(input);
    },
    { isActive },
  );
  usePasted(insert, { isActive });

  if (!isActive) {
    if (!value) return <Text dimColor wrap="truncate-end">{truncate(placeholder ?? '', cells)}</Text>;
    return <Text wrap="truncate-end">{truncate(value, cells)}</Text>;
  }

  const parts = graphemes(state.current.value);
  const { cursor } = state.current;
  const start = viewport(parts, cursor, state.current.scroll, cells);
  state.current.scroll = start;
  const lead = start > 0 ? ELLIPSIS : '';
  const before = parts.slice(start, cursor).join('');
  const under = parts[cursor] ?? ' ';
  let room = cells - width(lead) - width(before) - Math.max(1, width(under));
  let after = '';
  for (const g of parts.slice(cursor + 1)) {
    const w = width(g);
    if (w > room) break;
    room -= w;
    after += g;
  }

  if (!parts.length && placeholder) {
    return (
      <Text wrap="truncate-end">
        {plainText ? glyph.cursor : <Text inverse> </Text>}
        <Text dimColor>{truncate(placeholder, cells - 2)}</Text>
      </Text>
    );
  }
  return (
    <Text wrap="truncate-end">
      <Text dimColor>{lead}</Text>
      {before}
      {plainText ? glyph.cursor : <Text inverse>{under}</Text>}
      {after}
    </Text>
  );
}
