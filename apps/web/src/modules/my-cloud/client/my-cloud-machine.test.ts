import { describe, expect, it } from 'vitest';
import {
  type MyCloudEvent,
  type MyCloudState,
  type MyCloudView,
  initialMyCloudState,
  myCloudReducer,
} from './my-cloud-machine';

const LIVE = { mode: 'live', apiId: 1, apiHash: '0'.repeat(32) } as const;

/** Runs `events` from `state`. */
const run = (state: MyCloudState, ...events: MyCloudEvent[]) => events.reduce(myCloudReducer, state);

const intro = initialMyCloudState(LIVE, false);
const unlock = initialMyCloudState(LIVE, true);
const qr = run(intro, { type: 'connect' });
const password = run(qr, { type: 'ask-password', hint: 'pet', retry: false });
const passphrase = run(qr, { type: 'signed-in' });
const connected = run(passphrase, { type: 'save-start' }, { type: 'saved' });

/** Every event, once, for the "nothing else moves" checks. */
const ALL_EVENTS: MyCloudEvent[] = [
  { type: 'connect' },
  { type: 'qr', link: 'tg://login?token=a' },
  { type: 'ask-password', hint: null, retry: false },
  { type: 'password-sent' },
  { type: 'signed-in' },
  { type: 'sign-in-failed' },
  { type: 'load-failed' },
  { type: 'cancel' },
  { type: 'save-start' },
  { type: 'saved' },
  { type: 'save-failed', problem: 'failed' },
  { type: 'unlock-start' },
  { type: 'unlocked' },
  { type: 'unlock-failed', problem: 'network' },
  { type: 'lock' },
  { type: 'disconnect-start' },
  { type: 'disconnected', loggedOut: true },
  { type: 'disconnect-failed', loggedOut: true },
  { type: 'closed' },
];

describe('My Cloud’s first step (#698)', () => {
  it('is unavailable without the server’s settings, whatever is kept', () => {
    for (const saved of [false, true])
      expect(initialMyCloudState({ mode: 'unavailable' }, saved)).toEqual({ saved, view: { step: 'unavailable' } });
  });

  it('is the introduction with nothing kept, and the unlock form with a kept session, live or fake', () => {
    for (const connection of [LIVE, { mode: 'fake' } as const]) {
      expect(initialMyCloudState(connection, false).view).toEqual({ step: 'intro', notice: null });
      expect(initialMyCloudState(connection, true).view).toEqual({
        step: 'unlock',
        busy: false,
        problem: null,
        notice: null,
      });
    }
  });

  it('never leaves unavailable', () => {
    const unavailable = initialMyCloudState({ mode: 'unavailable' }, false);
    for (const event of ALL_EVENTS) expect(myCloudReducer(unavailable, event)).toBe(unavailable);
  });
});

describe('connecting by QR code (#698)', () => {
  it('starts from the introduction and from the unlock form (Forgot your passphrase?), waiting for a code', () => {
    expect(qr).toEqual({ saved: false, view: { step: 'qr', link: null } });
    expect(run(unlock, { type: 'connect' })).toEqual({ saved: true, view: { step: 'qr', link: null } });
  });

  it('shows each new link Telegram gives, replacing the last', () => {
    const first = run(qr, { type: 'qr', link: 'tg://login?token=a' });
    expect(first.view).toEqual({ step: 'qr', link: 'tg://login?token=a' });
    expect(run(first, { type: 'qr', link: 'tg://login?token=b' }).view).toEqual({
      step: 'qr',
      link: 'tg://login?token=b',
    });
  });

  it('asks for the cloud password, again after a wrong one, and waits while Telegram checks it', () => {
    expect(password.view).toEqual({ step: 'password', hint: 'pet', retry: false, busy: false });
    const sent = run(password, { type: 'password-sent' });
    expect(sent.view).toEqual({ step: 'password', hint: 'pet', retry: false, busy: true });
    expect(run(sent, { type: 'ask-password', hint: 'pet', retry: true }).view).toEqual({
      step: 'password',
      hint: 'pet',
      retry: true,
      busy: false,
    });
  });

  it('goes on to the passphrase once signed in, from the code or the password', () => {
    expect(passphrase.view).toEqual({ step: 'passphrase', busy: false, problem: null });
    expect(run(password, { type: 'password-sent' }, { type: 'signed-in' }).view).toEqual(passphrase.view);
  });

  it('goes back to the start, saying so, when the sign-in fails or Telegram’s client doesn’t load', () => {
    expect(run(qr, { type: 'sign-in-failed' }).view).toEqual({ step: 'intro', notice: 'sign-in-failed' });
    expect(run(password, { type: 'sign-in-failed' }).view).toEqual({ step: 'intro', notice: 'sign-in-failed' });
    expect(run(qr, { type: 'load-failed' }).view).toEqual({ step: 'intro', notice: 'load-failed' });
    // With a kept session, the start is the unlock form.
    expect(run(unlock, { type: 'connect' }, { type: 'load-failed' }).view).toEqual({
      step: 'unlock',
      busy: false,
      problem: null,
      notice: 'load-failed',
    });
  });

  it('cancels from the code, the password and the passphrase, back to the start, quietly', () => {
    for (const state of [qr, password, passphrase]) expect(run(state, { type: 'cancel' })).toEqual(intro);
    expect(run(unlock, { type: 'connect' }, { type: 'cancel' })).toEqual(unlock);
  });

  it('doesn’t cancel while the passphrase is locking and saving', () => {
    const saving = run(passphrase, { type: 'save-start' });
    expect(run(saving, { type: 'cancel' })).toBe(saving);
  });
});

describe('choosing a passphrase (#698)', () => {
  it('waits while locking and saving, then is connected with a kept session', () => {
    const saving = run(passphrase, { type: 'save-start' });
    expect(saving.view).toEqual({ step: 'passphrase', busy: true, problem: null });
    expect(connected).toEqual({ saved: true, view: { step: 'connected', busy: false } });
  });

  it('says why saving failed, and lets the person try again', () => {
    for (const problem of ['unauthenticated', 'unavailable', 'passphrase', 'failed'] as const) {
      const failed = run(passphrase, { type: 'save-start' }, { type: 'save-failed', problem });
      expect(failed).toEqual({ saved: false, view: { step: 'passphrase', busy: false, problem } });
      expect(run(failed, { type: 'save-start' }).view).toEqual({ step: 'passphrase', busy: true, problem: null });
    }
  });
});

describe('unlocking (#698)', () => {
  it('waits while unlocking, then is connected', () => {
    const unlocking = run(unlock, { type: 'unlock-start' });
    expect(unlocking.view).toEqual({ step: 'unlock', busy: true, problem: null, notice: null });
    expect(run(unlocking, { type: 'unlocked' })).toEqual({ saved: true, view: { step: 'connected', busy: false } });
  });

  it('stays on the form with the problem the person can act on', () => {
    for (const problem of [
      'wrong-passphrase',
      'rate-limited',
      'network',
      'unauthenticated',
      'unavailable',
      'failed',
      'load-failed',
    ] as const)
      expect(run(unlock, { type: 'unlock-start' }, { type: 'unlock-failed', problem })).toEqual({
        saved: true,
        view: { step: 'unlock', busy: false, problem, notice: null },
      });
  });

  it('goes back to the introduction when nothing is kept any more, or the session ended', () => {
    expect(run(unlock, { type: 'unlock-start' }, { type: 'unlock-failed', problem: 'none' })).toEqual(intro);
    expect(run(unlock, { type: 'unlock-start' }, { type: 'unlock-failed', problem: 'ended' })).toEqual({
      saved: false,
      view: { step: 'intro', notice: 'ended' },
    });
  });

  it('clears an old problem and notice as a new try starts', () => {
    const failed = run(unlock, { type: 'unlock-start' }, { type: 'unlock-failed', problem: 'network' });
    expect(run(failed, { type: 'unlock-start' }).view).toEqual({
      step: 'unlock',
      busy: true,
      problem: null,
      notice: null,
    });
  });

  it('doesn’t start a QR sign-in while unlocking', () => {
    const unlocking = run(unlock, { type: 'unlock-start' });
    expect(run(unlocking, { type: 'connect' })).toBe(unlocking);
  });
});

describe('connected (#698)', () => {
  it('locks back to the unlock form, saying it is locked', () => {
    expect(run(connected, { type: 'lock' })).toEqual({
      saved: true,
      view: { step: 'unlock', busy: false, problem: null, notice: 'locked' },
    });
  });

  it('disconnects to the introduction, saying whether Telegram ended the session', () => {
    const disconnecting = run(connected, { type: 'disconnect-start' });
    expect(disconnecting.view).toEqual({ step: 'connected', busy: true });
    expect(run(disconnecting, { type: 'lock' })).toBe(disconnecting);
    expect(run(disconnecting, { type: 'disconnected', loggedOut: true })).toEqual({
      saved: false,
      view: { step: 'intro', notice: 'disconnected' },
    });
    expect(run(disconnecting, { type: 'disconnected', loggedOut: false })).toEqual({
      saved: false,
      view: { step: 'intro', notice: 'disconnected-here' },
    });
  });

  it('says when the copy couldn’t be deleted, and finishes once a retry deletes it', () => {
    const failed = run(connected, { type: 'disconnect-start' }, { type: 'disconnect-failed', loggedOut: true });
    expect(failed).toEqual({ saved: true, view: { step: 'disconnect-failed', loggedOut: true, busy: false } });
    const retrying = run(failed, { type: 'disconnect-start' });
    expect(retrying.view).toEqual({ step: 'disconnect-failed', loggedOut: true, busy: true });
    expect(run(retrying, { type: 'disconnect-failed', loggedOut: true }).view).toEqual(failed.view);
    expect(run(retrying, { type: 'disconnected', loggedOut: true }).view).toEqual({
      step: 'intro',
      notice: 'disconnected',
    });
  });
});

describe('leaving the page (#698)', () => {
  it('goes back to the start from a sign-in, the passphrase or a connection, as the connection closes', () => {
    for (const state of [qr, password, passphrase]) expect(run(state, { type: 'closed' })).toEqual(intro);
    expect(run(connected, { type: 'closed' })).toEqual(home(true));
  });

  it('lets go of an unlock under way, so the form is ready when the page comes back', () => {
    expect(run(unlock, { type: 'unlock-start' }, { type: 'closed' })).toEqual(unlock);
  });

  it('changes nothing on the start itself', () => {
    for (const state of [intro, unlock]) expect(run(state, { type: 'closed' })).toBe(state);
  });
});

describe('late answers (#698)', () => {
  /** The events each step takes; every other one is a late answer and changes nothing. */
  const TAKES: Record<MyCloudView['step'], MyCloudEvent['type'][]> = {
    unavailable: [],
    intro: ['connect'],
    qr: ['qr', 'ask-password', 'signed-in', 'sign-in-failed', 'load-failed', 'cancel', 'closed'],
    password: ['ask-password', 'password-sent', 'signed-in', 'sign-in-failed', 'cancel', 'closed'],
    passphrase: ['save-start', 'saved', 'save-failed', 'cancel', 'closed'],
    unlock: ['connect', 'unlock-start', 'unlocked', 'unlock-failed'],
    connected: ['lock', 'disconnect-start', 'disconnected', 'disconnect-failed', 'closed'],
    'disconnect-failed': ['disconnect-start', 'disconnected', 'disconnect-failed'],
  };
  const failed = run(connected, { type: 'disconnect-failed', loggedOut: false });

  it('ignores every event that doesn’t belong to the step', () => {
    for (const state of [intro, qr, password, passphrase, unlock, connected, failed])
      for (const event of ALL_EVENTS)
        if (!TAKES[state.view.step].includes(event.type))
          expect(myCloudReducer(state, event), `${state.view.step} ${event.type}`).toBe(state);
  });
});

/** The start for `saved`, as the machine draws it. */
function home(saved: boolean): MyCloudState {
  return saved ? { saved, view: { step: 'unlock', busy: false, problem: null, notice: null } } : intro;
}
