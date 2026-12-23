// One terminal row built from styled segments. Rows are sized by the caller, never wrapped.

import { Text } from 'ink';
import { width } from '../text';

export interface Seg {
  text: string;
  color?: string;
  bold?: boolean;
  dim?: boolean;
  inverse?: boolean;
  underline?: boolean;
}

export type SegLike = Seg | string | null | false | undefined;

export const seg = (text: string, style: Omit<Seg, 'text'> = {}): Seg => ({ text, ...style });

export function segsWidth(segs: SegLike[]): number {
  let total = 0;
  for (const s of segs) if (s) total += width(typeof s === 'string' ? s : s.text);
  return total;
}

/** Left and right groups pushed to opposite edges of a row `cells` wide. */
export function spread(left: SegLike[], right: SegLike[], cells: number): SegLike[] {
  const gap = Math.max(1, cells - segsWidth(left) - segsWidth(right));
  return [...left, ' '.repeat(gap), ...right];
}

export function Line({ segs }: { segs?: SegLike[] }) {
  const parts = (segs ?? []).filter((s): s is Seg | string => !!s);
  if (!parts.length) return <Text> </Text>;
  return (
    <Text wrap="truncate-end">
      {parts.map((s, i) =>
        typeof s === 'string' ? (
          s
        ) : (
          <Text key={i} color={s.color} bold={s.bold} dimColor={s.dim} inverse={s.inverse} underline={s.underline}>
            {s.text}
          </Text>
        ),
      )}
    </Text>
  );
}
