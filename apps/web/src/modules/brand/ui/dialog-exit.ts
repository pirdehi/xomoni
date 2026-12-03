'use client';
// Waiting for a Fluent dialog to finish closing before the page navigates (#543). A modal dialog hides the rest of the
// page from assistive technology while it is open, and shows it again once its closing motion ends. A navigation in
// between hides the page it left (Cache Components keep it, hidden) before that motion ends, and the page shown next
// stayed hidden from screen readers, as the browser tests found. So an action that closes a dialog and then navigates
// waits for the dialog's surface to finish leaving first, or for a short limit, whichever comes first.
import { useCallback, useMemo, useRef } from 'react';

/** The longest a page waits for a dialog's closing motion, in milliseconds: it is about a quarter of a second. */
export const DIALOG_EXIT_LIMIT_MS = 1_000;

/**
 * For one dialog: `surfaceMotion`, to pass to its `Dialog`, and `exited()`, called just before the dialog is closed,
 * which resolves once its surface has finished leaving, or after `limitMs`.
 */
export function useDialogExit() {
  const waiting = useRef<(() => void) | null>(null);
  const surfaceMotion = useMemo(
    () => ({
      onMotionFinish: (_: null, data: { direction: 'enter' | 'exit' }) => {
        if (data.direction !== 'exit') return;
        waiting.current?.();
        waiting.current = null;
      },
    }),
    [],
  );
  const exited = useCallback(
    (limitMs: number = DIALOG_EXIT_LIMIT_MS) =>
      new Promise<void>((resolve) => {
        const limit = setTimeout(resolve, limitMs);
        waiting.current = () => {
          clearTimeout(limit);
          resolve();
        };
      }),
    [],
  );
  return { surfaceMotion, exited };
}
