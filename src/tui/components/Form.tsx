// A keyboard form: a scrolling list of toggles, selects, text fields and actions, grouped
// under section headings. The options editor, the settings screen and the per-video
// choices are all built from this.

import { useKeys } from '../hooks/useKeys';
import { Box, type Key } from 'ink';
import { useRef, useState } from 'react';
import { clampOffset, moveIndex } from '../hooks/useListNav';
import { colors, glyph } from '../theme';
import { fit, truncate, width as cellWidth, wrapLines } from '../text';
import { MULTI_PICKER_HINTS, Picker, PICKER_HINTS, type PickerItem } from './Dialogs';
import type { Hint } from './Frame';
import { Line, seg, type SegLike } from './Line';
import { TextInput } from './TextInput';

interface Base {
  key: string;
  label: string;
  /** One line of help shown under the list while the field is selected. */
  hint?: string;
  /** Shown dimmed: the field has no effect with the current choices. */
  muted?: boolean;
}

export type Field =
  | { kind: 'section'; label: string }
  | (Base & { kind: 'info'; value: string; color?: string })
  | (Base & { kind: 'toggle'; value: boolean; set(value: boolean): void })
  | (Base & { kind: 'select'; value: string; choices: PickerItem[]; set(value: string): void })
  | (Base & { kind: 'multi'; values: string[]; choices: PickerItem[]; set(values: string[]): void })
  | (Base & { kind: 'text'; value: string; placeholder?: string; set(value: string): void })
  | (Base & { kind: 'action'; value?: string; button?: boolean; run(): void });

type Focusable = Exclude<Field, { kind: 'section' } | { kind: 'info' }>;

const isFocusable = (field: Field): field is Focusable => field.kind !== 'section' && field.kind !== 'info';

export type FormMode = 'browse' | 'edit' | 'pick';

export interface FormState {
  focus: string | undefined;
  setFocus(key: string | undefined): void;
  mode: FormMode;
  setMode(mode: FormMode): void;
}

export function useFormState(initialFocus?: string): FormState {
  const [focus, setFocus] = useState<string | undefined>(initialFocus);
  const [mode, setMode] = useState<FormMode>('browse');
  return { focus, setFocus, mode, setMode };
}

function focusedField(fields: Field[], state: FormState): Focusable | undefined {
  const focusable = fields.filter(isFocusable);
  return focusable.find((f) => f.key === state.focus) ?? focusable[0];
}

/** Footer hints for whatever the form is doing right now. */
export function formHints(fields: Field[], state: FormState): Hint[] {
  const field = focusedField(fields, state);
  if (state.mode === 'edit') {
    return [
      { keys: 'Enter', label: 'Save' },
      { keys: 'Esc', label: 'Cancel' },
      { keys: 'Ctrl+U', label: 'Clear' },
    ];
  }
  if (state.mode === 'pick') return field?.kind === 'multi' ? MULTI_PICKER_HINTS : PICKER_HINTS;
  const hints: Hint[] = [{ keys: 'Up/Down', label: 'Move' }];
  if (field?.kind === 'toggle') hints.push({ keys: 'Space', label: field.value ? 'Turn off' : 'Turn on' });
  if (field?.kind === 'select') hints.push({ keys: 'Left/Right', label: 'Change' }, { keys: 'Enter', label: 'List' });
  if (field?.kind === 'multi') hints.push({ keys: 'Enter', label: 'Choose' });
  if (field?.kind === 'text') hints.push({ keys: 'Enter', label: 'Edit' });
  if (field?.kind === 'action') hints.push({ keys: 'Enter', label: field.button ? field.label : 'Open' });
  return hints;
}

export interface FormProps {
  fields: Field[];
  state: FormState;
  width: number;
  height: number;
  isActive?: boolean;
  onCancel(): void;
  /** Keys the form does not use. Return true when handled. */
  onKey?(input: string, key: Key): boolean | void;
}

function valueSegs(field: Exclude<Field, { kind: 'section' }>, active: boolean, cells: number): SegLike[] {
  switch (field.kind) {
    case 'info':
      return [seg(truncate(field.value, cells), { color: field.color })];
    case 'toggle':
      return [seg(field.value ? `${glyph.on} On` : `${glyph.off} Off`, { color: field.value ? colors.ok : undefined, bold: active })];
    case 'select': {
      const choice = field.choices.find((c) => c.value === field.value);
      const label = choice?.label ?? (field.value || 'Not set');
      if (!active) return [truncate(label, cells)];
      const shown = truncate(label, Math.max(4, cells - 4));
      const hint = truncate(choice?.hint ?? '', Math.max(0, cells - cellWidth(shown) - 7));
      return [seg('< ', { color: colors.accent }), seg(shown, { bold: true }), seg(' >', { color: colors.accent }), hint ? seg(`   ${hint}`, { dim: true }) : null];
    }
    case 'multi': {
      const labels = field.choices.filter((c) => field.values.includes(c.value)).map((c) => c.label);
      return [seg(truncate(labels.length ? labels.join(', ') : 'None', cells), { bold: active })];
    }
    case 'text':
      if (!field.value) return [seg(truncate(field.placeholder ?? 'Not set', cells), { dim: true })];
      return [seg(truncate(field.value, cells), { bold: active })];
    case 'action':
      return [seg(truncate(field.value ?? '', cells), { dim: !active })];
  }
}

export function Form({ fields, state, width, height, isActive = true, onCancel, onKey }: FormProps) {
  const [draft, setDraft] = useState('');
  const scroll = useRef(0);

  const focusable = fields.filter(isFocusable);
  const current = focusedField(fields, state);
  const focusPos = current ? focusable.indexOf(current) : 0;
  const rowIndex = current ? fields.indexOf(current) : 0;

  const hintRows = 2;
  const page = Math.max(1, height - hintRows);
  let offset = clampOffset(scroll.current, rowIndex, fields.length, page);
  // Keep a section heading on screen with its first field.
  if (offset === rowIndex && rowIndex > 0 && fields[rowIndex - 1].kind === 'section') offset = rowIndex - 1;
  scroll.current = offset;

  const focusAt = (pos: number) => {
    const next = focusable[Math.max(0, Math.min(focusable.length - 1, pos))];
    if (next) state.setFocus(next.key);
  };

  const jumpSection = (direction: 1 | -1) => {
    const starts = fields
      .map((f, i) => (f.kind === 'section' ? i : -1))
      .filter((i) => i >= 0)
      .map((i) => fields.slice(i + 1).find(isFocusable))
      .filter((f): f is Focusable => !!f)
      .map((f) => focusable.indexOf(f));
    if (!starts.length) return;
    const target = direction === 1 ? starts.find((pos) => pos > focusPos) ?? starts[0] : [...starts].reverse().find((pos) => pos < focusPos) ?? starts[starts.length - 1];
    focusAt(target);
  };

  const cycle = (field: Extract<Field, { kind: 'select' }>, direction: 1 | -1) => {
    if (!field.choices.length) return;
    const at = field.choices.findIndex((c) => c.value === field.value);
    const next = at === -1 ? 0 : (at + direction + field.choices.length) % field.choices.length;
    field.set(field.choices[next].value);
  };

  useKeys(
    (input, key) => {
      if (key.escape) return onCancel();
      if (key.tab) return jumpSection(key.shift ? -1 : 1);
      const moved = moveIndex(focusPos, focusable.length, page, input, key);
      if (moved != null) return focusAt(moved);
      const field = current;
      if (field) {
        const activate = key.return || input === ' ';
        if (field.kind === 'toggle' && (activate || key.leftArrow || key.rightArrow)) return field.set(!field.value);
        if (field.kind === 'select') {
          if (key.leftArrow) return cycle(field, -1);
          if (key.rightArrow || input === ' ') return cycle(field, 1);
          if (key.return) return state.setMode('pick');
        }
        if (field.kind === 'multi' && activate) return state.setMode('pick');
        if (field.kind === 'text' && key.return) {
          setDraft(field.value);
          return state.setMode('edit');
        }
        if (field.kind === 'action' && key.return) return field.run();
      }
      onKey?.(input, key);
    },
    { isActive: isActive && state.mode === 'browse' },
  );

  if (state.mode === 'pick' && current && (current.kind === 'select' || current.kind === 'multi')) {
    const field = current;
    return (
      <Box flexDirection="column" height={height}>
        <Picker
          title={field.label}
          items={field.choices}
          selected={field.kind === 'multi' ? field.values : [field.value]}
          multi={field.kind === 'multi'}
          width={width}
          height={height - 1}
          onPick={(value) => {
            if (field.kind === 'multi') {
              field.set(field.values.includes(value) ? field.values.filter((v) => v !== value) : [...field.values, value]);
            } else {
              field.set(value);
              state.setMode('browse');
            }
          }}
          onClose={() => state.setMode('browse')}
        />
        {field.hint ? <Line segs={[seg(truncate(field.hint, width), { dim: true })]} /> : null}
      </Box>
    );
  }

  const labelCells = Math.min(Math.max(14, Math.floor(width * 0.36)), Math.max(...focusable.map((f) => cellWidth(f.label)), 8) + 1);
  const valueCells = Math.max(8, width - 2 - labelCells - 1);
  const hintText = current?.hint ?? '';
  const position = focusable.length > 1 ? `${focusPos + 1}/${focusable.length}` : '';
  const hintLines = wrapLines(hintText, Math.max(10, width - position.length - 2), hintRows);

  return (
    <Box flexDirection="column" height={height}>
      <Box flexDirection="column" height={page}>
        {fields.slice(offset, offset + page).map((field, i) => {
          if (field.kind === 'section') {
            const label = ` ${field.label} `;
            return (
              <Line
                key={`section-${field.label}`}
                segs={[seg(glyph.rule.repeat(2), { dim: true }), seg(label, { bold: true }), seg(glyph.rule.repeat(Math.max(0, width - 2 - cellWidth(label))), { dim: true })]}
              />
            );
          }
          const active = field === current;
          const marker = seg(active ? `${glyph.marker} ` : '  ', { color: colors.accent, bold: true });
          if (field.kind === 'action' && field.button) {
            return <Line key={field.key} segs={[marker, seg(`[ ${field.label} ]`, { bold: true, color: active ? colors.accent : undefined, inverse: active })]} />;
          }
          const label = seg(fit(field.label, labelCells), { bold: active, dim: field.muted && !active });
          if (active && state.mode === 'edit' && field.kind === 'text') {
            return (
              <Box key={field.key} height={1} flexShrink={0}>
                <Line segs={[marker, label, ' ']} />
                <TextInput
                  value={draft}
                  onChange={setDraft}
                  width={valueCells}
                  placeholder={field.placeholder}
                  isActive={isActive}
                  onSubmit={(value) => {
                    field.set(value.trim());
                    state.setMode('browse');
                  }}
                  onCancel={() => state.setMode('browse')}
                />
              </Box>
            );
          }
          return <Line key={field.key ?? i} segs={[marker, label, ' ', ...valueSegs(field, active, valueCells)]} />;
        })}
      </Box>
      <Line segs={[seg(fit(hintLines[0] ?? '', width - position.length - 1), { dim: true }), ' ', seg(position, { dim: true })]} />
      <Line segs={[seg(hintLines[1] ?? '', { dim: true })]} />
    </Box>
  );
}
