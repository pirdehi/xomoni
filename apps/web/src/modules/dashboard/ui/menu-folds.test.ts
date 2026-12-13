// @vitest-environment happy-dom
import { act, render, renderHook } from '@testing-library/react';
import { createElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  MENU_FOLD_DEFAULTS,
  ResetMenuFolds,
  menuFoldKey,
  readMenuFold,
  resetMenuFolds,
  useMenuFold,
  writeMenuFold,
} from './menu-folds';

beforeEach(() => window.sessionStorage.clear());
afterEach(() => vi.restoreAllMocks());

describe('the sidebar’s folds (founder, 2026-12-13)', () => {
  it('opens My brand and closes My Channels and X before the person changes them', () => {
    expect(MENU_FOLD_DEFAULTS).toEqual({ brand: true, channels: false, x: false });
    expect(readMenuFold('brand')).toBe(true);
    expect(readMenuFold('channels')).toBe(false);
    expect(readMenuFold('x')).toBe(false);
  });

  it('keeps the person’s choice for the tab, one fold at a time', () => {
    writeMenuFold('channels', true);
    writeMenuFold('brand', false);
    expect(window.sessionStorage.getItem(menuFoldKey('channels'))).toBe('1');
    expect(window.sessionStorage.getItem(menuFoldKey('brand'))).toBe('0');
    expect(readMenuFold('channels')).toBe(true);
    expect(readMenuFold('brand')).toBe(false);
    expect(readMenuFold('x')).toBe(false);
  });

  it('reads anything stored but "1" as closed', () => {
    window.sessionStorage.setItem(menuFoldKey('brand'), 'open');
    expect(readMenuFold('brand')).toBe(false);
  });

  it('falls back to the defaults when storage can’t be read', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('denied');
    });
    expect(readMenuFold('brand')).toBe(true);
    expect(readMenuFold('x')).toBe(false);
  });

  it('keeps a choice storage refuses for this page, until storage takes one again', () => {
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });
    writeMenuFold('x', true);
    expect(readMenuFold('x')).toBe(true);
    setItem.mockRestore();
    writeMenuFold('x', false);
    expect(readMenuFold('x')).toBe(false);
    expect(window.sessionStorage.getItem(menuFoldKey('x'))).toBe('0');
  });

  it('forgets every choice on a reset, a refused one too, and redraws what shows them', () => {
    const x = renderHook(() => useMenuFold('x'));
    writeMenuFold('brand', false);
    writeMenuFold('channels', true);
    act(() => x.result.current.toggle());
    vi.spyOn(Storage.prototype, 'setItem').mockImplementationOnce(() => {
      throw new Error('quota');
    });
    writeMenuFold('channels', false);
    expect(x.result.current.open).toBe(true);
    act(() => resetMenuFolds());
    expect(x.result.current.open).toBe(false);
    expect(readMenuFold('brand')).toBe(true);
    expect(readMenuFold('channels')).toBe(false);
    for (const fold of ['brand', 'channels', 'x'] as const)
      expect(window.sessionStorage.getItem(menuFoldKey(fold))).toBeNull();
  });

  it('resets once drawn, drawing nothing, and leaves later choices alone', () => {
    writeMenuFold('channels', true);
    const { container, rerender } = render(createElement(ResetMenuFolds));
    expect(container).toBeEmptyDOMElement();
    expect(readMenuFold('channels')).toBe(false);
    writeMenuFold('channels', true);
    rerender(createElement(ResetMenuFolds));
    expect(readMenuFold('channels')).toBe(true);
  });

  it('keeps the defaults when storage refuses a reset', () => {
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
      throw new Error('denied');
    });
    expect(() => resetMenuFolds()).not.toThrow();
    expect(readMenuFold('brand')).toBe(true);
  });

  it('redraws every place that shows a fold when one of them toggles it', () => {
    const first = renderHook(() => useMenuFold('x'));
    const second = renderHook(() => useMenuFold('x'));
    const brand = renderHook(() => useMenuFold('brand'));
    expect(first.result.current.open).toBe(false);
    act(() => first.result.current.toggle());
    expect(first.result.current.open).toBe(true);
    expect(second.result.current.open).toBe(true);
    expect(brand.result.current.open).toBe(true);
    act(() => second.result.current.toggle());
    expect(first.result.current.open).toBe(false);
  });
});
