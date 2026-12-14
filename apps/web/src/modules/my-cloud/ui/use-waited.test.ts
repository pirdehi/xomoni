// @vitest-environment happy-dom
// Telegram's wait before trying again (#700, #701): over at once with nothing to wait for, else only once the seconds
// Telegram asked for have passed, and no timer left behind.
import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useWaited } from './use-waited';

afterEach(() => {
  vi.useRealTimers();
});

describe('waiting before trying again (#700, #701)', () => {
  it('is over at once with nothing to wait for', () => {
    expect(renderHook(() => useWaited(null)).result.current).toBe(true);
  });

  it('is over once the seconds asked for have passed, and not a moment before', () => {
    vi.useFakeTimers();
    const { result } = renderHook(() => useWaited(90));
    expect(result.current).toBe(false);
    act(() => {
      vi.advanceTimersByTime(89_999);
    });
    expect(result.current).toBe(false);
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(result.current).toBe(true);
  });

  it('leaves no timer behind when it goes', () => {
    vi.useFakeTimers();
    const { unmount } = renderHook(() => useWaited(30));
    expect(vi.getTimerCount()).toBe(1);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });
});
