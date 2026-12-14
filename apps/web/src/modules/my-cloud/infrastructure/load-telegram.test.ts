import { readFileSync } from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { TelegramConnector } from '../application/ports';
import { loadTelegramConnector } from './load-telegram';

const h = vi.hoisted(() => ({
  loaded: 0,
  connector: { signInWithQr: () => Promise.reject(new Error('mock')), resume: () => Promise.reject(new Error('mock')) },
}));

// Stands for the dynamically imported chunk: counts how often it is loaded and what it is given.
vi.mock('./mtcute-telegram', () => {
  h.loaded += 1;
  return { mtcuteConnector: vi.fn((): TelegramConnector => h.connector) };
});

beforeEach(() => vi.clearAllMocks());

describe('loadTelegramConnector', () => {
  it('gives nothing, and loads no mtcute, when My Cloud is unavailable', async () => {
    await expect(loadTelegramConnector({ mode: 'unavailable' })).resolves.toBeNull();
    expect(h.loaded).toBe(0);
  });

  it('gives the fake in fake mode, without loading mtcute', async () => {
    const connector = await loadTelegramConnector({ mode: 'fake' });
    expect(connector).not.toBeNull();
    await expect(connector?.resume('fake-session-1')).resolves.toEqual({ ok: false, failure: 'session-ended' });
    expect(h.loaded).toBe(0);
  });

  it('loads mtcute with Xomoni’s app in live mode', async () => {
    const connector = await loadTelegramConnector({ mode: 'live', apiId: 42, apiHash: 'a'.repeat(32) });
    const { mtcuteConnector } = await import('./mtcute-telegram');
    expect(connector).toBe(h.connector);
    expect(mtcuteConnector).toHaveBeenCalledWith({ apiId: 42, apiHash: 'a'.repeat(32) });
    expect(h.loaded).toBe(1);
  });

  it('imports mtcute and the fake only dynamically, so neither is in a bundle that doesn’t use it', () => {
    const source = readFileSync(path.join(import.meta.dirname, 'load-telegram.ts'), 'utf8');
    expect(source).toMatch(/await import\('\.\/mtcute-telegram'\)/);
    expect(source).toMatch(/await import\('\.\/fake-telegram'\)/);
    expect(source).not.toMatch(/^import (?!type ).*(mtcute-telegram|@mtcute|fake-telegram|fake-samples)/m);
  });
});
