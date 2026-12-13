// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FAKE_TELEGRAM_CONTROL, FAKE_TELEGRAM_STORAGE_KEY, fakeTelegramConnector } from './fake-telegram';

afterEach(() => {
  window.localStorage.clear();
  Reflect.deleteProperty(window, FAKE_TELEGRAM_CONTROL);
});

describe('fakeTelegramConnector in a browser', () => {
  it('keeps the issued and logged-out sessions in localStorage, so they survive a reload', async () => {
    const signal = new AbortController().signal;
    const cloud = await fakeTelegramConnector({ scanDelayMs: 0 }).signInWithQr({
      onQr: vi.fn(),
      askPassword: vi.fn(),
      signal,
    });
    const session = await cloud.exportSession();
    // A new connector stands for the page after a reload.
    await expect(fakeTelegramConnector().resume(session)).resolves.toMatchObject({ ok: true });
    await cloud.logOut();
    expect(JSON.parse(window.localStorage.getItem(FAKE_TELEGRAM_STORAGE_KEY) ?? '')).toEqual({
      issued: 1,
      ended: [session],
    });
    await expect(fakeTelegramConnector().resume(session)).resolves.toEqual({ ok: false, failure: 'session-ended' });
  });

  it('takes the controls Playwright sets on window', async () => {
    Reflect.set(window, FAKE_TELEGRAM_CONTROL, { unreachable: true });
    await expect(fakeTelegramConnector().resume('fake-session-1')).resolves.toEqual({ ok: false, failure: 'network' });
  });
});
