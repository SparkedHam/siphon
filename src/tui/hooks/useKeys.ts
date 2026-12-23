// Keyboard and paste hooks for screens. They go quiet while the window is too small to draw
// the screen, so a key pressed at the "make the window bigger" message cannot act on a
// screen nobody can see.

import { useInput, usePaste, type Key } from 'ink';
import { createContext, useContext } from 'react';

export const InputGate = createContext(true);

export function useKeys(handler: (input: string, key: Key) => void, options: { isActive?: boolean } = {}): void {
  const open = useContext(InputGate);
  useInput(handler, { isActive: open && options.isActive !== false });
}

export function usePasted(handler: (text: string) => void, options: { isActive?: boolean } = {}): void {
  const open = useContext(InputGate);
  usePaste(handler, { isActive: open && options.isActive !== false });
}
