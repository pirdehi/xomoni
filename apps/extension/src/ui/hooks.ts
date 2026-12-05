import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { db, hasConsent, kvGet, kvSet, recordRisk, riskEvents, upsertAccount } from '../shared/db';
import { isHandle } from '../shared/ids';
import { type RiskAssessment, assessRisk } from '../shared/risk';
import { DAY } from '../shared/time';
import { WARMUP_RESET_DAYS, earlierActiveDays, readFactor, spendsQuota, warmup } from '../shared/x-limits';
import type { PageInfo } from '../shared/messages';
import { type SignedOut, getSignedOut } from '../shared/session';
import type { Account } from '../shared/types';
import { runner } from '../engine/platform';
import { WorkerGone, workerTab } from '../engine/worker-tab';
import { errorMessage } from './format';
import { tabShare } from './tab-share';

/** Live state of the job runner in this dashboard tab (the `runner` singleton from `engine/runner.ts`). */
export function useRunner() {
  return useSyncExternalStore(runner.subscribe, runner.getState);
}

/**
 * The account the dashboard shows: last one seen in the worker, else the most recent; null while signed out of
 * Xomoni (#226), whatever accounts are stored.
 */
export function useActiveAccount(): Account | null | undefined {
  return useLiveQuery(async () => {
    if (await getSignedOut()) return null;
    const id = await kvGet<string | null>('activeAccount', null);
    const byId = id ? await db.accounts.get(id) : undefined;
    return byId ?? (await db.accounts.orderBy('updatedAt').last()) ?? null;
  });
}

/** What the dashboard knows about the X worker tab, refreshed by `useWorkerStatus`. */
export interface WorkerStatus {
  /** A worker tab exists. */
  open: boolean;
  /** The content script's last `ping` reply; null while the tab is loading or the content script does not answer. */
  info: PageInfo | null;
}

/**
 * Polls the worker tab; also registers the signed-in account it reports, with the handle X's page names when it is one
 * X allows (#345).
 */
export function useWorkerStatus(intervalMs = 3000): WorkerStatus {
  const [status, setStatus] = useState<WorkerStatus>({ open: false, info: null });
  useEffect(() => {
    let alive = true;
    const tick = async () => {
      try {
        const open = (await workerTab.current()) != null;
        const info = open ? await workerTab.ping() : null;
        if (!alive) return;
        setStatus({ open, info });
        // Signed out (#226), the account in the X window waits for the person's *Continue as*.
        if (info?.viewerId && !(await getSignedOut())) {
          // Only a handle X allows, as the service worker takes from X's pages: a page that names the account some
          // other way, such as X's /i/user/<id>, never replaces the handle Xomoni knows (#345).
          const handle = info.handle && isHandle(info.handle) ? info.handle : '';
          const known = await db.accounts.get(info.viewerId);
          if (!known || (handle && known.handle !== handle)) await upsertAccount({ id: info.viewerId, handle });
          if ((await kvGet<string | null>('activeAccount', null)) !== info.viewerId)
            await kvSet('activeAccount', info.viewerId);
        }
      } catch (err) {
        if (alive && err instanceof WorkerGone) setStatus({ open: false, info: null });
      }
    };
    void tick();
    const t = setInterval(() => void tick(), intervalMs);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [intervalMs]);
  return status;
}

/** Whether the dashboard shares the X tab now ("Run hidden", #140). */
export function useTabShare() {
  return useSyncExternalStore(tabShare.subscribe, tabShare.sharing);
}

/**
 * "Run hidden" (#140): opens Chrome's picker for the person to share the X tab, then says what happened. Call it
 * from a click; closing the picker says nothing.
 */
export async function runHidden() {
  try {
    const outcome = await tabShare.start();
    if (outcome === 'sharing')
      toast('Running hidden: you can minimize or cover the X window now. Xomoni doesn’t record or send it.', 'good');
    else if (outcome === 'not-a-tab') toast('Choose a Chrome tab: the X tab in the small X window.', 'critical');
    else if (outcome === 'unsupported')
      toast('This browser can’t share a tab. Keep part of the X window on screen instead.', 'critical');
  } catch (err) {
    toast(errorMessage(err), 'critical');
  }
}

/**
 * How long a job may still wait for a hidden X window while a tab is shared. A shared X tab is never hidden and the
 * job continues within seconds, so after this the shared tab is another one.
 */
export const WRONG_TAB_MS = 15_000;

/**
 * Stops sharing once it no longer helps: when no job runs, and when the job still waits for a hidden X window
 * `WRONG_TAB_MS` after the tab was shared (the person chose another tab). The app shell runs it.
 */
export function useShareGuard() {
  const sharing = useTabShare();
  const { status, need } = useRunner();
  const waitingForWindow = status === 'attention' && need === 'hidden';
  useEffect(() => {
    if (!sharing) return;
    if (status === 'idle') {
      tabShare.stop();
      return;
    }
    if (!waitingForWindow) return;
    const timer = setTimeout(() => {
      tabShare.stop();
      toast(
        'The shared tab wasn’t the X window’s, so Xomoni stopped sharing it. Press Run hidden and choose the tab in the small X window.',
        'critical',
      );
    }, WRONG_TAB_MS);
    return () => clearTimeout(timer);
  }, [sharing, status, waitingForWindow]);
}

/** The current sign-out of Xomoni (#226), kept current; null while signed in, undefined while loading. */
export function useSignedOut(): SignedOut | null | undefined {
  return useLiveQuery(getSignedOut);
}

/** Why a job paused when the person signed out of Xomoni (#226); its log and card say so. */
export const SIGNED_OUT_PAUSE = 'Paused: you signed out of Xomoni. It continues where it stopped when you sign in.';

/**
 * Pauses this tab's job once the person signs out of Xomoni (#226), whichever dashboard tab they did it in: the job
 * may run in another tab than the one with the sign-out dialog. `onSignedOut` runs on the change from signed in to
 * signed out while this tab is open, wherever the sign-out was made (#232): not for a dashboard opened signed out, so
 * an X window opened there to sign in again stays. The app shell runs it.
 */
export function useSignOutGuard(onSignedOut?: (signedOut: SignedOut) => void) {
  const signedOut = useSignedOut();
  const { status } = useRunner();
  const before = useRef(signedOut);
  useEffect(() => {
    if (signedOut && status !== 'idle' && status !== 'stopping') runner.pause(SIGNED_OUT_PAUSE);
  }, [signedOut, status]);
  useEffect(() => {
    const was = before.current;
    before.current = signedOut;
    if (was === null && signedOut) onSignedOut?.(signedOut);
  }, [signedOut, onSignedOut]);
}

type Toast = { id: number; tone: 'good' | 'critical' | 'neutral'; text: string };
let toasts: Toast[] = [];
const toastListeners = new Set<() => void>();
let toastSeq = 0;

/** Shows a message in the bottom-right corner for 5 seconds. It can be called from anywhere, including outside React. */
export function toast(text: string, tone: Toast['tone'] = 'neutral') {
  const id = ++toastSeq;
  toasts = [...toasts, { id, tone, text }];
  toastListeners.forEach((l) => l());
  setTimeout(() => {
    toasts = toasts.filter((t) => t.id !== id);
    toastListeners.forEach((l) => l());
  }, 5000);
}

/**
 * Takes every toast off the screen at once, before its 5 seconds are up. The toasts live outside React, so they
 * outlive the shell that showed them: tests clear them after each render, so one test's toast can't stand in for, or
 * hide behind, the next one's.
 */
export function clearToasts() {
  toasts = [];
  toastListeners.forEach((l) => l());
}

/** The toasts currently on screen; the app shell renders them. */
export function useToasts() {
  return useSyncExternalStore(
    (l) => {
      toastListeners.add(l);
      return () => toastListeners.delete(l);
    },
    () => toasts,
  );
}

/** A request for informed consent (#24) the consent dialog is showing: the X account, and how to answer. */
export interface ConsentRequest {
  accountId: string;
  answer: (agreed: boolean) => void;
}
let consentRequest: ConsentRequest | null = null;
const consentListeners = new Set<() => void>();
const showConsent = (request: ConsentRequest | null) => {
  consentRequest = request;
  consentListeners.forEach((l) => l());
};

/** Opens the consent dialog for an X account; resolves true once the person typed their consent. */
function askConsent(accountId: string): Promise<boolean> {
  consentRequest?.answer(false);
  return new Promise((resolve) =>
    showConsent({
      accountId,
      answer: (agreed) => {
        showConsent(null);
        resolve(agreed);
      },
    }),
  );
}

/** The consent request on screen, or null; the app shell renders the consent dialog for it. */
export function useConsentRequest() {
  return useSyncExternalStore(
    (l) => {
      consentListeners.add(l);
      return () => consentListeners.delete(l);
    },
    () => consentRequest,
  );
}

/**
 * Whether the person accepted the risks for this X account, asking now if they haven't (#24). Lets a page ask
 * before it creates a job, so closing the dialog leaves nothing behind (#186).
 */
export async function ensureConsent(accountId: string): Promise<boolean> {
  return (await hasConsent(accountId)) || askConsent(accountId);
}

/**
 * Starts or resumes a job without waiting for it: `runner.start` settles only when the job ends.
 * Before an X account's first job, the person must read the risks and type their consent (#24);
 * closing the dialog starts nothing. Errors that prevent the start (a job already running, another
 * dashboard tab holding the runner lock) are shown as a toast.
 */
export async function startJob(jobId: string) {
  const job = await db.jobs.get(jobId);
  if (job && !(await hasConsent(job.accountId)) && !(await askConsent(job.accountId))) return;
  runner.start(jobId).catch((err: unknown) => toast(errorMessage(err), 'critical'));
}

/**
 * The risk ladder for an account, live: re-evaluated at the current time whenever its risk events change, so a
 * new warning or a "resume anyway" shows at once, and every 30 seconds, so resume locks open on time.
 * Undefined while loading.
 */
export function useRisk(accountId: string | undefined): RiskAssessment | undefined {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setTick((n) => n + 1), 30_000);
    return () => clearInterval(id);
  }, []);
  return useLiveQuery(
    async () => assessRisk(accountId ? await riskEvents(accountId) : [], Date.now()),
    [accountId, tick],
  );
}

/**
 * Resumes a job the risk ladder is holding back, after the person typed their confirmation: records an
 * `override` event (the pace stays at a quarter for 48 hours), then starts the job.
 */
export async function resumeAnyway(jobId: string, accountId: string) {
  await recordRisk(accountId, 'override');
  await startJob(jobId);
}

/** The pace an account runs at now, as the limiter computes it when a run starts. */
export interface Pace {
  /** Warm-up step, already dropped back for recent warnings. */
  step: ReturnType<typeof warmup>;
  /** Share of the read caps: 1 for a Premium account, less otherwise (PLAYBOOK A6). */
  reads: number;
  /** The risk ladder. */
  risk: RiskAssessment;
  /** Share of Xomoni's one-fifth allowances in force: warm-up times the risk ladder, at most 1. */
  factor: number;
}

/**
 * The account's current pace (warm-up and risk ladder), live from the activity log and risk events.
 * Same rules as `Limiter.init`, so the dashboard's caps and time estimates match what a run will do.
 */
export function usePace(accountId: string | undefined): Pace | undefined {
  return useLiveQuery(async () => {
    if (!accountId) return undefined;
    const now = Date.now();
    const [logs, events, account] = await Promise.all([
      db.logs
        .where('[accountId+ts]')
        .between([accountId, now - WARMUP_RESET_DAYS * DAY], [accountId, Infinity])
        .toArray(),
      riskEvents(accountId),
      db.accounts.get(accountId),
    ]);
    const acted = logs.filter(
      (r) => r.outcome && r.action !== 'system' && r.action !== 'read' && spendsQuota(r.outcome),
    );
    const risk = assessRisk(events, now);
    const step = warmup(
      earlierActiveDays(
        acted.map((r) => r.ts),
        now,
      ),
      risk.warmupDrop,
    );
    return { step, risk, factor: Math.min(1, step.factor * risk.capFactor), reads: readFactor(account?.verified) };
  }, [accountId]);
}
