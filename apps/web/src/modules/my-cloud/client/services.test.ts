import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeVault } from '@test/fakes/my-cloud';
import { browserDeviceDownload } from '../infrastructure/device-download';
import { fakeMemoriFolder } from '../infrastructure/fake-memori-folder';
import { loadTelegramConnector } from '../infrastructure/load-telegram';
import { fileSystemMemoriFolder } from '../infrastructure/memori-folder';
import { webCryptoSessionLock } from '../infrastructure/session-lock';
import { myCloudServices } from './services';

vi.mock('../infrastructure/load-telegram', () => ({ loadTelegramConnector: vi.fn(() => Promise.resolve(null)) }));
vi.mock('../infrastructure/session-lock', () => ({
  webCryptoSessionLock: vi.fn(() => ({ lock: vi.fn(), unlock: vi.fn() })),
}));
vi.mock('../infrastructure/memori-folder', () => ({ fileSystemMemoriFolder: vi.fn(() => ({ adapter: 'browser' })) }));
vi.mock('../infrastructure/fake-memori-folder', () => ({ fakeMemoriFolder: vi.fn(() => ({ adapter: 'fake' })) }));
vi.mock('../infrastructure/device-download', () => ({ browserDeviceDownload: vi.fn(() => ({ adapter: 'download' })) }));

beforeEach(() => {
  vi.clearAllMocks();
});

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

  it('keeps opened files in the browser’s own memori folder, else hands them over as downloads (#700)', () => {
    const services = myCloudServices({ mode: 'live', apiId: 1, apiHash: 'hash' }, fakeVault().vault);
    expect(services.folder).toEqual({ adapter: 'browser' });
    expect(services.device).toEqual({ adapter: 'download' });
    expect(fakeMemoriFolder).not.toHaveBeenCalled();
    expect(browserDeviceDownload).toHaveBeenCalledTimes(1);
  });

  it('in fake mode, takes the folder the end-to-end tests steer, never the browser’s picker (#700)', () => {
    const services = myCloudServices({ mode: 'fake' }, fakeVault().vault);
    expect(services.folder).toEqual({ adapter: 'fake' });
    expect(fakeMemoriFolder).toHaveBeenCalledWith();
    expect(fileSystemMemoriFolder).not.toHaveBeenCalled();
    expect(services.device).toEqual({ adapter: 'download' });
  });
});
