// Runs one job at a time from the dashboard page. A Web Lock makes sure only
// one open dashboard tab drives the worker.
import { NEED_TITLE, type Need } from '../shared/attention';
import { db, recordRisk } from '../shared/db';
import { ATTENTION_ID, FINISHED_ID } from '../shared/notification-ids';
import { RUNNER_LOCK, runnerLockHeld } from '../shared/runner-lock';
import type { CleanupFilter, CleanupOptions, DateRange, Job, JobState, ScanTarget } from '../shared/types';
import type { ArchiveMode } from '../shared/x-archive';
import { runArchive } from './archive';
import { refreshMatched, runCleanup } from './cleanup';
import { Interrupted, JobContext, NeedsYou, Stop } from './context';
import { runScan } from './scan';
import { runWatch } from './watch';
import { Aborted } from './timers';
import { type EnginePorts, NotReady, PageError, WorkerGone } from './ports';

const LOCK = RUNNER_LOCK;

/** What the dashboard shows about the runner in this tab; read with `runner.subscribe` and `runner.getState`. */
export interface RunnerState {
  /** The job this tab is running, or null when idle. */
  jobId: string | null;
  /** waiting = pacing / limits; attention = waiting for the person (see `need`). */
  status: 'idle' | 'running' | 'waiting' | 'attention' | 'stopping';
  message: string;
  /** When the current wait ends (epoch ms), while `status` is `waiting`. */
  waitUntil: number | null;
  /** When the current wait began (epoch ms), so the dashboard can show how much of it has passed. */
  waitFrom: number | null;
  /** What X needs from the person, while `status` is `attention`. */
  need: Need | null;
  /** The last start failed because another dashboard tab holds the runner lock. */
  busyElsewhere: boolean;
}

const IDLE: RunnerState = {
  jobId: null,
  status: 'idle',
  message: '',
  waitUntil: null,
  waitFrom: null,
  need: null,
  busyElsewhere: false,
};

type StopRequest = { state: Extract<JobState, 'paused' | 'cancelled'>; reason: string };

/** Why a job is paused when the person closed its X window (#535); only Resume, or a new start, opens it again. */
const WINDOW_CLOSED = 'The X window was closed. Resume to open it again.';

/**
 * Runs one job at a time in this dashboard tab, through the platform `ports` it is given (#11). The dashboard's
 * instance, wired to Chrome, is `runner` in `platform.ts`.
 */
export class Runner {
  private state: RunnerState = IDLE;
  private listeners = new Set<() => void>();
  private controller: AbortController | null = null;
  private stopRequest: StopRequest | null = null;

  constructor(private readonly ports: EnginePorts) {}
  private starting = false;

  /** Registers a state listener (for `useSyncExternalStore`); returns the unsubscribe function. */
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getState = () => this.state;

  private set(patch: Partial<RunnerState>) {
    // A new end time starts a new wait; the same one keeps its start.
    const waitFrom =
      patch.waitUntil === undefined
        ? this.state.waitFrom
        : patch.waitUntil === null
          ? null
          : patch.waitUntil === this.state.waitUntil
            ? this.state.waitFrom
            : Date.now();
    this.state = { ...this.state, ...patch, waitFrom };
    this.listeners.forEach((l) => l());
  }

  get busy() {
    return this.controller != null;
  }

  /**
   * Runs a job until it completes, pauses or stops, holding the Web Lock the whole time. Rejects if this tab
   * or another dashboard tab is already running a job.
   */
  async start(jobId: string) {
    // `starting` covers the moments before `execute` sets the controller, so two quick clicks can't both pass.
    if (this.controller || this.starting) throw new Error('A job is already running.');
    this.starting = true;
    try {
      const job = await db.jobs.get(jobId);
      if (!job) throw new Error('Job not found.');
      await navigator.locks.request(LOCK, { ifAvailable: true }, async (lock) => {
        if (!lock) {
          this.set({ busyElsewhere: true });
          throw new Error('Another Xomoni tab is already running a job. Use that tab, or close it.');
        }
        this.set({ busyElsewhere: false });
        await this.execute(job);
      });
    } finally {
      this.starting = false;
    }
  }

  /**
   * Aborts the current run: waits end at once, and an action already sent to the worker finishes first. The
   * job becomes `paused`.
   */
  pause(reason = 'Paused by you.') {
    this.request({ state: 'paused', reason });
  }

  /** Like `pause`, but the job ends as `cancelled`. */
  cancel(reason = 'Cancelled by you.') {
    this.request({ state: 'cancelled', reason });
  }

  /** The stop the person asked for while the job ran; `pause` and `cancel` set it from outside `execute`. */
  private requestedStop(): StopRequest | null {
    return this.stopRequest;
  }

  private request(req: StopRequest) {
    if (!this.controller) return;
    this.stopRequest = req;
    this.set({ status: 'stopping', message: 'Finishing the current step…', waitUntil: null });
    this.controller.abort();
  }

  /**
   * The person closed the run's X window (#535): the run stops at once, in the middle of a wait too, and the job ends
   * paused with `WINDOW_CLOSED`. A Pause or Cancel pressed before keeps its own reason.
   */
  private windowClosed(controller: AbortController) {
    if (controller.signal.aborted) return;
    this.set({ status: 'stopping', message: 'The X window was closed. Pausing…', waitUntil: null });
    controller.abort(new WorkerGone());
  }

  private async execute(job: Job) {
    const controller = new AbortController();
    this.controller = controller;
    this.stopRequest = null;
    Object.assign(job, { state: 'running', stateReason: '', startedAt: job.startedAt ?? Date.now(), finishedAt: null });
    this.set({ jobId: job.id, status: 'running', message: 'Starting…', waitUntil: null, need: null });

    const ctx = new JobContext(
      job,
      controller.signal,
      {
        status: (message, waitUntil) => {
          if (this.state.status === 'stopping' || this.state.status === 'attention') return;
          this.set({ status: waitUntil ? 'waiting' : 'running', message, waitUntil: waitUntil ?? null });
        },
        attention: (request) => {
          if (this.state.status === 'stopping') return;
          if (!request) {
            this.ports.notifier.clear(ATTENTION_ID);
            this.set({ status: 'running', message: 'Continuing…', waitUntil: null, need: null });
            return;
          }
          this.set({ status: 'attention', message: request.message, waitUntil: null, need: request.need });
          if (ctx.settings.notifications) {
            void this.ports.notifier.notify(
              ATTENTION_ID,
              `Xomoni needs you: ${NEED_TITLE[request.need]}`,
              `${request.message} “${job.title}” continues by itself afterwards.`,
              true,
            );
          }
        },
      },
      this.ports,
    );

    let final: { state: JobState; reason: string };
    let stoppedByYou: boolean;
    // Closing the X window pauses the job at once, not at its next step (#535).
    const unwatch = this.ports.xTab.onClosed(() => this.windowClosed(controller));
    try {
      await ctx.save();
      await ctx.init();
      // The display stays on while the job runs, so the X window stays on screen when the person steps away.
      if (ctx.settings.whileAway) this.ports.presence.keepDisplayOn(true);
      await ctx.log('info', 'system', `Started “${job.title}”`);
      await runSteps(ctx);
      // Completed, but with what the person should know, such as posts Xomoni couldn't see. If they pressed
      // Pause as the last step finished, the work is still done; it just needs no notification.
      final = { state: 'completed', reason: ctx.notes.join(' ') };
      stoppedByYou = this.requestedStop() != null;
    } catch (err) {
      // A safety stop wins over the person's Pause: its risk event is always recorded, so the risk ladder
      // hears of it, and the job ends blocked rather than paused (PLAYBOOK §7).
      const safetyStop = err instanceof Stop && (err.risk != null || err.state === 'blocked');
      if (err instanceof Stop && err.risk) await recordRisk(job.accountId, err.risk).catch(() => {});
      // The run stopped because the person closed the X window (`windowClosed`), not because they pressed Pause.
      const closed = !safetyStop && controller.signal.reason instanceof WorkerGone;
      stoppedByYou = !safetyStop && !closed && (err instanceof Aborted || controller.signal.aborted);
      if (stoppedByYou) final = this.requestedStop() ?? { state: 'paused', reason: 'Stopped.' };
      else if (closed || err instanceof WorkerGone) final = { state: 'paused', reason: WINDOW_CLOSED };
      else if (err instanceof Stop) final = { state: err.state, reason: err.message };
      else if (err instanceof PageError)
        final = {
          state: 'paused',
          reason: `The X page reported a problem: ${err.message}. Check the X window, then resume.`,
        };
      else final = { state: 'failed', reason: err instanceof Error ? err.message : String(err) };
    }
    unwatch();
    this.ports.notifier.clear(ATTENTION_ID);
    // After the runner recorded the stop's risk event, so the report includes it.
    job.health = await ctx.health().catch(() => job.health);

    try {
      job.state = final.state;
      job.stateReason = final.reason;
      if (final.state === 'completed' || final.state === 'cancelled' || final.state === 'failed')
        job.finishedAt = Date.now();
      await ctx.save();
      const { done, skipped, failed } = job.stats;
      const summary =
        job.kind === 'scan'
          ? `${job.stats.scanned.toLocaleString()} posts seen`
          : job.kind === 'watch'
            ? `${done.toLocaleString()} searches, ${job.stats.scanned.toLocaleString()} posts seen`
            : // An archive job is told by its reason alone: what X's page showed and what Xomoni did there.
              job.kind === 'archive'
              ? ''
              : `${done} done, ${skipped} skipped, ${failed} failed`;
      await ctx.log(
        final.state === 'completed'
          ? 'success'
          : final.state === 'paused' || final.state === 'cancelled'
            ? 'info'
            : 'error',
        'system',
        `${STATE_VERB[final.state]} “${job.title}”${summary ? ` — ${summary}` : ''}${final.reason ? `${summary ? '.' : ':'} ${final.reason}` : ''}`,
      );
      if (job.health) {
        await ctx.log(
          job.health.level > 0 || job.health.notice ? 'warn' : 'info',
          'system',
          `Account health: ${job.health.summary}`,
        );
      }
      if (!stoppedByYou && ctx.settings.notifications) {
        void this.ports.notifier.notify(
          FINISHED_ID,
          `Xomoni: ${STATE_VERB[final.state].replace(/:$/, '')} “${job.title}”`,
          [summary, final.reason || job.health?.summary || ''].filter(Boolean).join('. '),
        );
      }
    } finally {
      this.ports.presence.keepDisplayOn(false);
      this.controller = null;
      this.stopRequest = null;
      this.set(IDLE);
    }
  }
}

/**
 * Connects and runs the job's steps. When X needs the person (login, 2FA, a
 * check), waits for them; when the connection, X or the worker page fails,
 * waits that out. Then runs the steps again: jobs are resumable, and
 * everything already handled is skipped.
 */
async function runSteps(ctx: JobContext) {
  // Before X's Home is loaded and read (#377), which can wait for the pace or the connection: the card says what remains.
  if (ctx.job.kind === 'cleanup') await refreshMatched(ctx);
  for (;;) {
    try {
      await ctx.connect();
      if (ctx.job.kind === 'scan') await runScan(ctx);
      else if (ctx.job.kind === 'watch') await runWatch(ctx);
      else if (ctx.job.kind === 'archive') await runArchive(ctx);
      else await runCleanup(ctx);
      return;
    } catch (err) {
      if (ctx.signal.aborted) throw err;
      if (err instanceof NeedsYou) await ctx.waitForYou(err);
      else if (err instanceof Interrupted || err instanceof NotReady) await ctx.waitOut(err);
      else throw err;
    }
  }
}

const STATE_VERB: Record<JobState, string> = {
  queued: 'Queued',
  running: 'Running',
  waiting: 'Waiting for you:',
  paused: 'Paused',
  blocked: 'Stopped for safety:',
  completed: 'Finished',
  cancelled: 'Cancelled',
  failed: 'Failed',
};

/**
 * The runner of this dashboard tab. It runs one job at a time while holding the `xomoni-runner` Web Lock, so
 * only one open dashboard drives the worker.
 */

/**
 * Whether a job runs now, in this dashboard tab or another one: some runner holds the `xomoni-runner` Web Lock. Signing
 * out waits for it to be released (#226).
 */
export function jobRunning(): Promise<boolean> {
  return runnerLockHeld();
}

/**
 * A job still marked running with no runner holding the lock was interrupted: it is paused, and marked changed
 * (`updatedAt`), so the next status report tells xomoni.com it is paused rather than leaving it running there (#345).
 */
export async function recoverInterruptedJobs() {
  await navigator.locks.request(LOCK, { ifAvailable: true }, async (lock) => {
    if (!lock) return;
    await db.jobs.where('state').anyOf('running', 'waiting').modify({
      state: 'paused',
      stateReason: 'Xomoni was closed while this job was running. Resume to continue.',
      updatedAt: Date.now(),
    });
  });
}

const emptyStats = () => ({ matched: 0, done: 0, skipped: 0, failed: 0, scanned: 0 });

/** Stores a new queued cleanup job and returns it; it does not start it. */
export async function createCleanupJob(
  accountId: string,
  title: string,
  filter: CleanupFilter,
  options: CleanupOptions,
) {
  const now = Date.now();
  const job: Job = {
    id: crypto.randomUUID(),
    accountId,
    kind: 'cleanup',
    title,
    filter,
    options,
    scan: null,
    state: 'queued',
    phase: '',
    stateReason: '',
    stats: emptyStats(),
    createdAt: now,
    startedAt: null,
    finishedAt: null,
    updatedAt: now,
  };
  await db.jobs.put(job);
  return job;
}

/** States of a job that hasn't ended: Ready, running, waiting for the person, paused or stopped for safety. */
const OPEN_STATES: ReadonlySet<JobState> = new Set(['queued', 'running', 'waiting', 'paused', 'blocked']);

/**
 * Whether `job` is one of the Library's reads from X (*Complete my copy* or *Read one part*, #185) that hasn't ended:
 * Ready, running, waiting for the person, paused or stopped for safety. An account has at most one (#442). A scan of
 * a date range isn't one of them.
 */
export function isOpenRead(job: Job): boolean {
  return job.kind === 'scan' && job.scan !== 'range' && OPEN_STATES.has(job.state);
}

/** What the person is told when `createScanJob` refuses a second read (#442). */
export const READ_ALREADY_OPEN = 'A read from X is already open: start, resume or cancel it under Activity first.';

/** Thrown by `createScanJob` when the account already has a read that hasn't ended (#442); `job` is that read. */
export class ReadAlreadyOpen extends Error {
  constructor(public readonly job: Job) {
    super(READ_ALREADY_OPEN);
    this.name = 'ReadAlreadyOpen';
  }
}

/**
 * Stores a new queued scan job and returns it; it does not start it. A `range` scan needs its `range`.
 *
 * One read per account (#442): a read of the Library (any target but `range`) is refused with `ReadAlreadyOpen` while
 * the account has one that hasn't ended (`isOpenRead`). The check and the write are one transaction, so two dashboard
 * tabs can't both pass it. The runner would run two reads one after the other anyway, each within the same pacing,
 * caps and risk ladder; this keeps a forgotten Ready or paused read from waiting behind a new one.
 */
export async function createScanJob(accountId: string, title: string, scan: ScanTarget, range?: DateRange) {
  const now = Date.now();
  const job: Job = {
    id: crypto.randomUUID(),
    accountId,
    kind: 'scan',
    title,
    filter: null,
    options: null,
    scan,
    ...(range ? { range } : {}),
    state: 'queued',
    phase: '',
    stateReason: '',
    stats: emptyStats(),
    createdAt: now,
    startedAt: null,
    finishedAt: null,
    updatedAt: now,
  };
  await db.transaction('rw', db.jobs, async () => {
    if (scan !== 'range') {
      const open = (await db.jobs.where('accountId').equals(accountId).toArray()).find(isOpenRead);
      if (open) throw new ReadAlreadyOpen(open);
    }
    await db.jobs.put(job);
  });
  return job;
}

/**
 * Cancels a job that was never started (Ready), as its card's *Cancel* does, and returns whether it did (#441). A job
 * that started meanwhile, in this dashboard tab or another, is left alone: only its runner may stop it. `updatedAt`
 * moves, so xomoni.com hears of the cancel.
 */
export async function cancelReady(jobId: string): Promise<boolean> {
  return db.transaction('rw', db.jobs, async () => {
    const job = await db.jobs.get(jobId);
    if (job?.state !== 'queued') return false;
    const now = Date.now();
    await db.jobs.update(jobId, {
      state: 'cancelled',
      stateReason: 'Cancelled by you.',
      finishedAt: now,
      updatedAt: now,
    });
    return true;
  });
}

/** The title of an account's watch job. */
export const WATCH_TITLE = 'Watch X searches';

/**
 * The account's watch job (#158): the one not yet finished, or a new queued one. An account has at most one, so
 * Start watching resumes it, and its counts add up across runs. It does not start it.
 */
export async function watchJob(accountId: string): Promise<Job> {
  const jobs = await db.jobs.where('accountId').equals(accountId).toArray();
  const open = jobs.find((j) => j.kind === 'watch' && j.finishedAt == null);
  if (open) return open;
  const now = Date.now();
  const job: Job = {
    id: crypto.randomUUID(),
    accountId,
    kind: 'watch',
    title: WATCH_TITLE,
    filter: null,
    options: null,
    scan: null,
    state: 'queued',
    phase: '',
    stateReason: '',
    stats: emptyStats(),
    createdAt: now,
    startedAt: null,
    finishedAt: null,
    updatedAt: now,
  };
  await db.jobs.put(job);
  return job;
}

/** The titles of archive jobs (#186): the person's *Get my archive*, and the dashboard's own look while X makes it. */
export const ARCHIVE_TITLE: Record<ArchiveMode, string> = {
  get: 'Get X’s archive',
  look: 'Look for X’s archive',
};

/**
 * The account's archive job (#186): the one not yet finished, set to `mode`, or a new queued one. An account has at
 * most one, so asking twice, or a look while the person's own job waits, never opens X's page in two jobs. It does
 * not start it.
 */
export async function archiveJob(accountId: string, mode: ArchiveMode): Promise<Job> {
  const jobs = await db.jobs.where('accountId').equals(accountId).toArray();
  const open = jobs.find((j) => j.kind === 'archive' && j.finishedAt == null);
  // The person's own request wins over a look; a look never turns their request into one.
  if (open) {
    if (mode === 'get' && open.archive !== 'get') {
      Object.assign(open, { archive: mode, title: ARCHIVE_TITLE[mode], updatedAt: Date.now() });
      await db.jobs.put(open);
    }
    return open;
  }
  const now = Date.now();
  const job: Job = {
    id: crypto.randomUUID(),
    accountId,
    kind: 'archive',
    title: ARCHIVE_TITLE[mode],
    filter: null,
    options: null,
    scan: null,
    archive: mode,
    state: 'queued',
    phase: '',
    stateReason: '',
    stats: emptyStats(),
    createdAt: now,
    startedAt: null,
    finishedAt: null,
    updatedAt: now,
  };
  await db.jobs.put(job);
  return job;
}
