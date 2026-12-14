// My Cloud's browser composition root (ADR-0069): the page's real services. Telegram's client is loaded only when the
// person connects or unlocks (`loadTelegramConnector`, mtcute or the end-to-end tests' fake), the person's lock is
// WebCrypto's, and the server's sealed copy is reached through the Server Actions the page hands in (a client module
// may not import server code).
import { loadTelegramConnector } from '../infrastructure/load-telegram';
import { webCryptoSessionLock } from '../infrastructure/session-lock';
import type { MyCloudConnection } from '../domain/settings';
import type { MyCloudServices, SessionVault } from './use-my-cloud';

/** The services of My Cloud's page for `connection`, with `vault` the server's three actions. */
export function myCloudServices(connection: MyCloudConnection, vault: SessionVault): MyCloudServices {
  return {
    loadConnector: () => loadTelegramConnector(connection),
    lock: webCryptoSessionLock(),
    vault,
  };
}
