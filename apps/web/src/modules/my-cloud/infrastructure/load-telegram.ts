// Picks My Cloud's Telegram adapter for the connection the server chose (`domain/settings.ts`). mtcute is imported
// dynamically, so its code and WebAssembly (about 310 KB gzipped, ADR-0069) load only on the My Cloud page, and only
// when Telegram is live there; the fake is small and imported statically.
import type { TelegramConnector } from '../application/ports';
import type { MyCloudConnection } from '../domain/settings';
import { fakeTelegramConnector } from './fake-telegram';

/**
 * The `TelegramConnector` for `connection`: null when My Cloud isn't available, the in-memory fake in `fake` mode, and
 * mtcute with Xomoni's own app in `live` mode. Rejects only when mtcute's chunk can't be fetched (offline, or a deploy
 * replaced it); the page should then offer to reload.
 */
export async function loadTelegramConnector(connection: MyCloudConnection): Promise<TelegramConnector | null> {
  switch (connection.mode) {
    case 'unavailable':
      return null;
    case 'fake':
      return fakeTelegramConnector();
    case 'live': {
      const { mtcuteConnector } = await import('./mtcute-telegram');
      return mtcuteConnector({ apiId: connection.apiId, apiHash: connection.apiHash });
    }
  }
}
