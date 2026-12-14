// Picks My Cloud's Telegram adapter for the connection the server chose (`domain/settings.ts`). Both adapters are
// imported dynamically: mtcute's code and WebAssembly (about 310 KB gzipped, ADR-0069) load only on the My Cloud page
// and only when Telegram is live there, and the end-to-end tests' fake, with its sample files, only in fake mode.
import type { TelegramConnector } from '../application/ports';
import type { MyCloudConnection } from '../domain/settings';

/**
 * The `TelegramConnector` for `connection`: null when My Cloud isn't available, the in-memory fake in `fake` mode, and
 * mtcute with Xomoni's own app in `live` mode. Rejects only when the adapter's chunk can't be fetched (offline, or a
 * deploy replaced it); the page should then offer to reload.
 */
export async function loadTelegramConnector(connection: MyCloudConnection): Promise<TelegramConnector | null> {
  switch (connection.mode) {
    case 'unavailable':
      return null;
    case 'fake': {
      const { fakeTelegramConnector } = await import('./fake-telegram');
      return fakeTelegramConnector();
    }
    case 'live': {
      const { mtcuteConnector } = await import('./mtcute-telegram');
      return mtcuteConnector({ apiId: connection.apiId, apiHash: connection.apiHash });
    }
  }
}
