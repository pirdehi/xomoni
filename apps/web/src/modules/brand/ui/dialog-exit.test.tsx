// @vitest-environment happy-dom
import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DIALOG_EXIT_LIMIT_MS, useDialogExit } from './dialog-exit';

afterEach(() => {
  vi.useRealTimers();
});

describe('waiting for a dialog to close (#543)', () => {
  it('resolves once the surface has finished leaving, not when it finished entering', async () => {
    const { result } = renderHook(() => useDialogExit());
    const done = vi.fn();
    const closed = result.current.exited().then(done);
    result.current.surfaceMotion.onMotionFinish(null, { direction: 'enter' });
    await Promise.resolve();
    expect(done).not.toHaveBeenCalled();
    result.current.surfaceMotion.onMotionFinish(null, { direction: 'exit' });
    await closed;
    expect(done).toHaveBeenCalledTimes(1);
  });

  it('gives up waiting after its limit, so a page never hangs', async () => {
    vi.useFakeTimers();
    const { result } = renderHook(() => useDialogExit());
    const done = vi.fn();
    const closed = result.current.exited().then(done);
    await act(() => vi.advanceTimersByTimeAsync(DIALOG_EXIT_LIMIT_MS - 1));
    expect(done).not.toHaveBeenCalled();
    await act(() => vi.advanceTimersByTimeAsync(1));
    await closed;
    expect(done).toHaveBeenCalledTimes(1);
  });

  it('keeps its handlers from one render to the next', () => {
    const { result, rerender } = renderHook(() => useDialogExit());
    const first = result.current;
    rerender();
    expect(result.current.surfaceMotion).toBe(first.surfaceMotion);
    expect(result.current.exited).toBe(first.exited);
  });
});
