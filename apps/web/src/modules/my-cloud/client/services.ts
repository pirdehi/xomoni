// My Cloud's browser composition root (ADR-0067): the page's real services. Telegram's client is loaded only when the
// person connects or unlocks (`loadTelegramConnector`, mtcute or the end-to-end tests' fake), the person's lock is
// WebCrypto's, and the server's sealed copy is reached through the Server Actions the page hands in (a client module
// may not import server code). Opened files go to the person's `memori` folder through the File System Access API, or,
// in fake mode, the same adapter steered by the end-to-end tests' controls (#700); where the browser keeps no folder,
// they are normal downloads.
import { browserDeviceDownload } from '../infrastructure/device-download';
import { fakeMemoriFolder } from '../infrastructure/fake-memori-folder';
import { loadTelegramConnector } from '../infrastructure/load-telegram';
import { fileSystemMemoriFolder } from '../infrastructure/memori-folder';
import { webCryptoSessionLock } from '../infrastructure/session-lock';
import type { MyCloudConnection } from '../domain/settings';
import type { MyCloudServices, SessionVault } from './use-my-cloud';

/**
 * The services of My Cloud's page for `connection`, with `vault` the server's three actions. Nothing here touches the
 * browser until it is used, so the page can make them while it renders on the server.
 */
export function myCloudServices(connection: MyCloudConnection, vault: SessionVault): MyCloudServices {
  return {
    loadConnector: () => loadTelegramConnector(connection),
    lock: webCryptoSessionLock(),
    vault,
    folder: connection.mode === 'fake' ? fakeMemoriFolder() : fileSystemMemoriFolder(),
    device: browserDeviceDownload(),
  };
}
