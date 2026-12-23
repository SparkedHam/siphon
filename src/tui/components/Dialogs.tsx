// Small modal pieces a screen swaps in for its body: a yes/no question, a one-line prompt,
// and a pick-from-a-list menu. Each owns the keyboard while it is shown.

import { useKeys } from '../hooks/useKeys';
import { Box } from 'ink';
import { useState, type ReactNode } from 'react';
import { useListNav } from '../hooks/useListNav';
import { colors, glyph } from '../theme';
import { fit, truncate, wrapLines } from '../text';
import type { Hint } from './Frame';
import { Line, seg } from './Line';
import { TextInput } from './TextInput';

export const CONFIRM_HINTS: Hint[] = [
  { keys: 'y', label: 'Yes' },
  { keys: 'n/Esc', label: 'No, go back' },
];

export const PROMPT_HINTS: Hint[] = [
  { keys: 'Enter', label: 'Save' },
  { keys: 'Esc', label: 'Cancel' },
];

export const PICKER_HINTS: Hint[] = [
  { keys: 'Up/Down', label: 'Move' },
  { keys: 'Enter', label: 'Choose' },
  { keys: 'Esc', label: 'Close' },
];

export const MULTI_PICKER_HINTS: Hint[] = [
  { keys: 'Up/Down', label: 'Move' },
  { keys: 'Space', label: 'Turn on or off' },
  { keys: 'Enter/Esc', label: 'Done' },
];

function Panel({ title, width, children }: { title: string; width: number; children: ReactNode }) {
  return (
    <Box flexDirection="column" width={width} borderStyle="single" borderColor={colors.accent} paddingX={1}>
      <Line segs={[seg(truncate(title, width - 4), { bold: true })]} />
      {children}
    </Box>
  );
}

export interface ConfirmProps {
  title: string;
  detail?: string;
  width: number;
  onYes(): void;
  onNo(): void;
}

export function Confirm({ title, detail, width, onYes, onNo }: ConfirmProps) {
  useKeys((input, key) => {
    if (input === 'y' || input === 'Y') onYes();
    else if (input === 'n' || input === 'N' || key.escape) onNo();
  });
  const inner = Math.min(width, 72);
  return (
    <Panel title={title} width={inner}>
      {wrapLines(detail ?? '', inner - 4, 4).map((line, i) => (
        <Line key={i} segs={[line]} />
      ))}
      <Line />
      <Line segs={[seg('y', { bold: true, color: colors.accent }), ' Yes     ', seg('n', { bold: true, color: colors.accent }), ' No']} />
    </Panel>
  );
}

export interface PromptProps {
  title: string;
  detail?: string;
  initial?: string;
  placeholder?: string;
  width: number;
  onSubmit(value: string): void;
  onCancel(): void;
}

export function Prompt({ title, detail, initial = '', placeholder, width, onSubmit, onCancel }: PromptProps) {
  const [value, setValue] = useState(initial);
  const inner = Math.min(width, 72);
  return (
    <Panel title={title} width={inner}>
      {detail ? <Line segs={[seg(truncate(detail, inner - 4), { dim: true })]} /> : null}
      <Box>
        <Line segs={[seg(`${glyph.marker} `, { color: colors.accent })]} />
        <TextInput value={value} onChange={setValue} onSubmit={onSubmit} onCancel={onCancel} width={inner - 6} placeholder={placeholder} />
      </Box>
    </Panel>
  );
}

export interface PickerItem {
  value: string;
  label: string;
  hint?: string;
}

export interface PickerProps {
  title: string;
  items: PickerItem[];
  /** Values that are currently chosen. */
  selected: string[];
  multi?: boolean;
  width: number;
  height: number;
  onPick(value: string): void;
  onClose(): void;
}

export function Picker({ title, items, selected, multi, width, height, onPick, onClose }: PickerProps) {
  const page = Math.max(1, Math.min(items.length, height - 3));
  const first = Math.max(0, items.findIndex((item) => selected.includes(item.value)));
  const nav = useListNav(items.length, page, first);
  useKeys((input, key) => {
    if (key.escape) return onClose();
    if (nav.handle(input, key)) return;
    const item = items[nav.index];
    if (!item) return;
    if (multi) {
      if (input === ' ') onPick(item.value);
      else if (key.return) onClose();
    } else if (key.return || input === ' ') {
      onPick(item.value);
    }
  });

  const inner = Math.min(width, 76);
  const cells = inner - 4;
  const labelCells = Math.min(cells - 6, Math.max(...items.map((item) => item.label.length), 8) + 2);
  const more = items.length > page ? `  ${nav.offset + 1}-${nav.offset + page} of ${items.length}` : '';
  return (
    <Panel title={title + more} width={inner}>
      {items.slice(nav.offset, nav.offset + page).map((item, i) => {
        const active = nav.offset + i === nav.index;
        const chosen = selected.includes(item.value);
        const mark = multi ? (chosen ? glyph.on : glyph.off) : chosen ? '(*)' : '( )';
        return (
          <Line
            key={item.value}
            segs={[
              seg(active ? `${glyph.marker} ` : '  ', { color: colors.accent }),
              seg(`${mark} `, { color: chosen ? colors.ok : undefined }),
              seg(fit(item.label, labelCells), { bold: active }),
              seg(truncate(item.hint ?? '', Math.max(0, cells - 6 - labelCells)), { dim: true }),
            ]}
          />
        );
      })}
    </Panel>
  );
}
