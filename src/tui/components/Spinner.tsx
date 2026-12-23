import { useEffect, useState } from 'react';
import { colors, SPINNER_FRAMES } from '../theme';
import { Line, seg } from './Line';

export function useSpinner(active = true): string {
  const [frame, setFrame] = useState(0);
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => setFrame((f) => (f + 1) % SPINNER_FRAMES.length), 120);
    return () => clearInterval(timer);
  }, [active]);
  return SPINNER_FRAMES[frame];
}

export function Spinner({ label }: { label: string }) {
  const frame = useSpinner();
  return <Line segs={[seg(frame, { color: colors.accent, bold: true }), ` ${label}`]} />;
}
