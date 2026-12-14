import { describe, expect, it, vi } from 'vitest';
import { fakeVault } from '@test/fakes/my-cloud';
import { loadTelegramConnector } from '../infrastructure/load-telegram';
import { webCryptoSessionLock } from '../infrastructure/session-lock';
import { myCloudServices } from './services';

vi.mock('../infrastructure/load-telegram', () => ({ loadTelegramConnector: vi.fn(() => Promise.resolve(null)) }));
vi.mock('../infrastructure/session-lock', () => ({
  webCryptoSessionLock: vi.fn(() => ({ lock: vi.fn(), unlock: vi.fn() })),
}));

describe('My Cloud’s browser services (#698)', () => {
  it('loads Telegram’s client only when asked, for the server’s connection', async () => {
    const connection = { mode: 'fake' } as const;
    const services = myCloudServices(connection, fakeVault().vault);
    expect(loadTelegramConnector).not.toHaveBeenCalled();
    expect(await services.loadConnector()).toBeNull();
    expect(loadTelegramConnector).toHaveBeenCalledWith(connection);
  });

  it('locks with WebCrypto and reaches the server through the vault it was handed', () => {
    const { vault } = fakeVault();
    const services = myCloudServices({ mode: 'unavailable' }, vault);
    expect(webCryptoSessionLock).toHaveBeenCalled();
    expect(services.lock).toBe(vi.mocked(webCryptoSessionLock).mock.results.at(-1)?.value);
    expect(services.vault).toBe(vault);
  });
});
