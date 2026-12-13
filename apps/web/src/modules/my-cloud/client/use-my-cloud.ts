'use client';
// My Cloud's page in the browser (ADR-0067, #698): the state machine (`my-cloud-machine.ts`) driven by Telegram, the
// person's lock and the server's sealed copy, each injected (`MyCloudServices`), so the page's tests run on fakes.
// The open connection to Telegram is held in a ref, never in state. The passphrase and the cloud password come in as
// arguments and go straight on to the lock or to Telegram; the session string never leaves `application/connect.ts`.
// Nothing is written to localStorage, sessionStorage, IndexedDB or cookies, and nothing is logged. The connection is
// closed when the page is hidden into the back-forward cache or the component goes; a session never kept is logged out
// so it doesn't linger in Telegram's list of devices.
import { useCallback, useEffect, useReducer, useRef } from 'react';
import {
  type SessionVault,
  closeQuietly,
  disconnect as disconnectCloud,
  discardSession,
  forgetSealedCopy,
  lockAndSave,
  unlockAndResume,
} from '../application/connect';
import type { SessionLock, TelegramCloud, TelegramConnector } from '../application/ports';
import type { MyCloudConnection } from '../domain/settings';
import { type MyCloudState, initialMyCloudState, myCloudReducer } from './my-cloud-machine';

export type { SessionVault } from '../application/connect';

/** What My Cloud's page needs from the outside: Telegram (loaded only when needed), the person's lock and the server. */
export interface MyCloudServices {
  /** Loads the Telegram client: mtcute, or the fake for the end-to-end tests. Null when it couldn't be loaded. */
  loadConnector(): Promise<TelegramConnector | null>;
  /** The person's lock (layer 1). */
  lock: SessionLock;
  /** The server's sealed copy, through its Server Actions. */
  vault: SessionVault;
}

/** What the page can do, step by step, and where it is. */
export interface MyCloudControls {
  /** Where the page is. */
  state: MyCloudState;
  /** Starts a QR sign-in (*Connect Telegram*, *Forgot your passphrase?*). */
  connect: () => void;
  /** Cancels the sign-in, or the new session before it is kept; a session never kept is logged out. */
  cancel: () => void;
  /** Sends the cloud password to Telegram, and only there. */
  sendPassword: (password: string) => void;
  /** Locks the new session with `passphrase` and keeps it. Resolves once it is kept or refused. */
  choosePassphrase: (passphrase: string) => Promise<void>;
  /** Opens the kept session with `passphrase`. Resolves once it is open or refused. */
  unlock: (passphrase: string) => Promise<void>;
  /** Closes the connection in this page; the session stays kept. */
  lock: () => void;
  /** Ends the session at Telegram and deletes the sealed copy. */
  disconnect: () => Promise<void>;
  /** After a failed disconnect: deletes the sealed copy again. */
  retryForget: () => Promise<void>;
}

/** The connection this page has open, and whether its session is kept (so leaving closes it rather than ending it). */
interface OpenCloud {
  cloud: TelegramCloud;
  kept: boolean;
}

/** Waits for the person's cloud password; `reject` when they cancel. */
interface PasswordWait {
  resolve(password: string): void;
  reject(reason: Error): void;
}

/** An `AbortError`, as a cancelled sign-in rejects with. */
function abortError(): Error {
  return new DOMException('My Cloud sign-in cancelled', 'AbortError');
}

/** Lets go of a connection: a kept one is closed; one never kept is logged out of Telegram. */
function release(open: OpenCloud | null): void {
  if (!open) return;
  void (open.kept ? closeQuietly(open.cloud) : discardSession(open.cloud));
}

/**
 * My Cloud's page state and actions for the signed-in person `userId`, starting from `saved` (the server keeps a
 * session for them) and `connection` (the server's settings). `services` are fixed for the page's life.
 */
export function useMyCloud({
  connection,
  userId,
  saved,
  services,
}: {
  connection: MyCloudConnection;
  userId: string;
  saved: boolean;
  services: MyCloudServices;
}): MyCloudControls {
  const [state, dispatch] = useReducer(myCloudReducer, undefined, () => initialMyCloudState(connection, saved));
  const connector = useRef<Promise<TelegramConnector | null> | null>(null);
  const open = useRef<OpenCloud | null>(null);
  const signIn = useRef<AbortController | null>(null);
  const password = useRef<PasswordWait | null>(null);
  // Bumped whenever the page lets go of what is running (cancel, lock, leaving), so a late answer is let go of too.
  const generation = useRef(0);
  const loggedOut = useRef(false);

  const loadConnector = useCallback(async () => {
    connector.current ??= services.loadConnector().catch(() => null);
    const loaded = await connector.current;
    if (!loaded) connector.current = null;
    return loaded;
  }, [services]);

  /** Stops a sign-in that is running and lets go of the open connection. */
  const letGo = useCallback(() => {
    generation.current += 1;
    signIn.current?.abort();
    signIn.current = null;
    password.current?.reject(abortError());
    password.current = null;
    release(open.current);
    open.current = null;
  }, []);

  const connect = useCallback(() => {
    letGo();
    dispatch({ type: 'connect' });
    const run = generation.current;
    const controller = new AbortController();
    signIn.current = controller;
    void (async () => {
      const telegram = await loadConnector();
      if (run !== generation.current) return;
      if (!telegram) {
        dispatch({ type: 'load-failed' });
        return;
      }
      try {
        const cloud = await telegram.signInWithQr({
          onQr: (link) => {
            if (run === generation.current) dispatch({ type: 'qr', link });
          },
          askPassword: (hint, retry) =>
            new Promise<string>((resolve, reject) => {
              if (run !== generation.current) {
                reject(abortError());
                return;
              }
              password.current = { resolve, reject };
              dispatch({ type: 'ask-password', hint, retry });
            }),
          signal: controller.signal,
        });
        if (run !== generation.current) {
          void discardSession(cloud);
          return;
        }
        signIn.current = null;
        open.current = { cloud, kept: false };
        dispatch({ type: 'signed-in' });
      } catch {
        if (run !== generation.current) return;
        signIn.current = null;
        password.current = null;
        dispatch({ type: 'sign-in-failed' });
      }
    })();
  }, [letGo, loadConnector]);

  const cancel = useCallback(() => {
    letGo();
    dispatch({ type: 'cancel' });
  }, [letGo]);

  const sendPassword = useCallback((value: string) => {
    const waiting = password.current;
    if (!waiting) return;
    password.current = null;
    dispatch({ type: 'password-sent' });
    waiting.resolve(value);
  }, []);

  const choosePassphrase = useCallback(
    async (passphrase: string) => {
      const current = open.current;
      if (!current || current.kept) return;
      const run = generation.current;
      dispatch({ type: 'save-start' });
      const outcome = await lockAndSave(services, current.cloud, passphrase, userId);
      if (run !== generation.current) return;
      if (outcome.ok) {
        current.kept = true;
        dispatch({ type: 'saved' });
      } else dispatch({ type: 'save-failed', problem: outcome.problem });
    },
    [services, userId],
  );

  const unlock = useCallback(
    async (passphrase: string) => {
      const run = generation.current;
      dispatch({ type: 'unlock-start' });
      const telegram = await loadConnector();
      if (run !== generation.current) return;
      if (!telegram) {
        dispatch({ type: 'unlock-failed', problem: 'load-failed' });
        return;
      }
      const outcome = await unlockAndResume({ ...services, connector: telegram }, passphrase, userId);
      if (run !== generation.current) {
        if (outcome.ok) void closeQuietly(outcome.cloud);
        return;
      }
      if (outcome.ok) {
        open.current = { cloud: outcome.cloud, kept: true };
        dispatch({ type: 'unlocked' });
      } else dispatch({ type: 'unlock-failed', problem: outcome.problem });
    },
    [loadConnector, services, userId],
  );

  const lock = useCallback(() => {
    letGo();
    dispatch({ type: 'lock' });
  }, [letGo]);

  const disconnect = useCallback(async () => {
    const current = open.current;
    if (!current) return;
    open.current = null;
    dispatch({ type: 'disconnect-start' });
    const outcome = await disconnectCloud(services.vault, current.cloud);
    loggedOut.current = outcome.loggedOut;
    dispatch({ type: outcome.forgotten ? 'disconnected' : 'disconnect-failed', loggedOut: outcome.loggedOut });
  }, [services]);

  const retryForget = useCallback(async () => {
    dispatch({ type: 'disconnect-start' });
    const forgotten = await forgetSealedCopy(services.vault);
    dispatch({ type: forgotten ? 'disconnected' : 'disconnect-failed', loggedOut: loggedOut.current });
  }, [services]);

  // Leaving: hidden into the back-forward cache (`pagehide`) or unmounted, the connection closes.
  useEffect(() => {
    const onPageHide = () => {
      letGo();
      dispatch({ type: 'closed' });
    };
    window.addEventListener('pagehide', onPageHide);
    return () => {
      window.removeEventListener('pagehide', onPageHide);
      letGo();
    };
  }, [letGo]);

  return { state, connect, cancel, sendPassword, choosePassphrase, unlock, lock, disconnect, retryForget };
}
