// Shared state and safety policy for one job run.
import { type Need, needMessage, pageNeed } from '../shared/attention';
import { addLog, db, getSettings, hasConsent, recordRisk, riskEvents } from '../shared/db';
import { isHandle } from '../shared/ids';
import { type JobHealth, type SampleTally, healthReport } from '../shared/health';
import type { ActionResult, ContentState, PageInfo } from '../shared/messages';
import { RISK_LABELS, type RiskAssessment, type RiskEventKind, assessRisk } from '../shared/risk';
import { DEFAULT_SETTINGS } from '../shared/settings';
import { DAY, HOUR } from '../shared/time';
import type { ActionKind, Item, Job, JobState, LogLevel, Outcome, Settings } from '../shared/types';
import { BUDGETS, type BudgetId, capReset, quotaHit, readBudgetFor, unexplainedRefusal } from '../shared/x-limits';
import { Limiter } from './limiter';
import { Aborted, randomBetween, sleep } from './timers';
import { type EnginePorts, NotReady, type Presence, WorkerGone, type XTab } from './ports';

/** How long a job waits for the person before pausing. */
const WAIT_FOR_YOU_MS = HOUR;
/**
 * How long it waits for a hidden X window. Longer: waiting is no risk with X, and with "keep going while I'm away"
 * the window comes forward by itself once the person steps away, so the job shouldn't pause before that.
 */
const WAIT_FOR_WINDOW_MS = DAY;
/** No keyboard or mouse this long counts as away. */
const AWAY_SECONDS = 120;
/** Brings the X window forward at most this often, so a window something else keeps covering isn't raised in a loop. */
const RAISE_EVERY_MS = 5 * 60_000;
/** The page must look right this long before continuing (X redirects mid-login). */
const SETTLED_MS = 5000;
/** How long X may take to render the X window's page before a job reads its notices; then it waits it out (#375). */
const RENDER_TIMEOUT_MS = 30_000;
/** How often to look again while X renders the page. */
const RENDER_CHECK_MS = 500;
/** X's Home, where X shows notices such as a limited account's; a run reads it first (#377). */
const HOME_URL = 'https://x.com/home';
/** The same check this many times with no progress in between means waiting won't help. */
const MAX_REPEAT_NEEDS = 3;
/** Connection or X trouble this long with no progress pauses the job. */
const OUTAGE_LIMIT_MS = 3 * HOUR;
/** How often to check whether the browser is back online. */
const ONLINE_CHECK_MS = 10_000;

/** Whether the browser has a network connection. True where `navigator` is missing. */
const online = () => (globalThis as { navigator?: Partial<Navigator> }).navigator?.onLine !== false;

/** What to do when X limits the account; shown when a job stops for a restriction. */
const RESTRICTED_ADVICE =
  'The account may be limited or read-only. Xomoni stopped at the first refusal and won’t retry. Use X normally, wait until X lifts the limit, then resume with the Careful preset.';

/** Thrown to end a run; `state` is what the job becomes. */
export class Stop extends Error {
  constructor(
    public state: Extract<JobState, 'paused' | 'blocked' | 'failed' | 'cancelled'>,
    message: string,
    /** A risk-ladder event the runner records for this stop (see `risk.ts`), when it hasn't been already. */
    public risk?: RiskEventKind,
  ) {
    super(message);
  }
}

const timeOf = (ms: number) =>
  new Date(ms).toLocaleString(undefined, { weekday: 'short', hour: '2-digit', minute: '2-digit' });

/**
 * Why a job may not run now under the risk ladder, or null when it may. Full stops never end on their own;
 * resume locks end at `resumeAt`.
 */
export function riskBlock(risk: RiskAssessment): string | null {
  if (risk.fullStop) {
    return `Risk level 4 (Full stop): ${risk.reason}. Xomoni won’t resume on its own. Rest the account, and resume only if you decide to, by typing your confirmation.`;
  }
  if (risk.resumeAt) {
    return `Risk level ${risk.level} (${RISK_LABELS[risk.level]}): ${risk.reason}. Resume is locked until ${timeOf(risk.resumeAt)}. Use X normally meanwhile.`;
  }
  return null;
}

/** Loads of the same page after X refused it for its quota, each after X's reset, before the job pauses (PLAYBOOK A5). */
export const MAX_QUOTA_RETRIES = 3;

/** Why a job pauses when X refused the same page for its quota after `MAX_QUOTA_RETRIES` waits for its reset. */
export const KEPT_RATE_LIMITING = `X kept rate-limiting this page after ${MAX_QUOTA_RETRIES} waits for its reset. Rest the account for a few hours, then resume.`;

/**
 * Loads a page of posts (`ctx.navigate`) and returns what it shows once X answered it, whatever that is, unless X
 * refused it for its quota (a 429, or nothing remaining: `pageRateLimit`). Then the refusal goes through `settle`,
 * which puts it on the risk ladder (Caution; a second within an hour stops the job) and waits for X's reset plus
 * 30–90 s, and the same page is loaded again, up to `MAX_QUOTA_RETRIES` times, after which the job pauses (PLAYBOOK
 * A2, A5). Every job that reads pages of posts loads them through here, so none goes on past X's refusal (#392).
 */
export async function loadPage(
  ctx: Pick<JobContext, 'navigate' | 'pageRateLimit' | 'settle'>,
  url: string,
): Promise<ContentState> {
  for (let refused = 0; ; refused++) {
    const since = Date.now();
    const content = await ctx.navigate(url);
    if (content.kind === 'tweets' || content.kind === 'empty') return content;
    const rateLimit = await ctx.pageRateLimit(since);
    if (!rateLimit) return content;
    if (refused >= MAX_QUOTA_RETRIES) throw new Stop('paused', KEPT_RATE_LIMITING);
    await ctx.settle('read', null, rateLimit);
  }
}

/** What interrupted a run: the connection or X's servers. A worker page that stops answering is `NotReady`. */
export type InterruptionKind = 'offline' | 'outage';

/**
 * Thrown when the connection drops or X's servers fail. Neither says anything about the posts, so nothing is
 * counted as failed: the runner waits it out (`JobContext.waitOut`) and runs the job's steps again (PLAYBOOK
 * F6).
 */
export class Interrupted extends Error {
  constructor(
    public kind: InterruptionKind,
    message: string,
  ) {
    super(message);
  }
}

/**
 * What an HTTP status from X means for the run: `offline` when the browser is offline or the request got no
 * answer (status 0), `outage` for X's server errors (5xx), and null for anything else.
 */
export function interruptionOf(http: number | null | undefined, isOnline: boolean): InterruptionKind | null {
  if (!isOnline || http === 0) return 'offline';
  if (http != null && http >= 500) return 'outage';
  return null;
}

/** Minutes to wait after the `n`th interruption in a row with no progress (from 1): 1, 2, 4, 8, 16, then 30. */
export function backoffMinutes(n: number): number {
  return Math.min(30, 2 ** Math.max(0, n - 1));
}

/** Thrown when only the person can continue: the runner waits for them, then restarts the job's steps. */
export class NeedsYou extends Error {
  constructor(
    public need: Need,
    message: string,
    /** Raised from X's answer to an action, so the page may not show X's prompt yet. */
    public fromAction = false,
  ) {
    super(message);
  }
}

/** Callbacks from a running job to the runner, which shows them in the dashboard. */
export interface RunnerHooks {
  /** A progress line; `waitUntil` (epoch ms) is set while the limiter waits. */
  status(message: string, waitUntil?: number | null): void;
  /** Called with what X needs from the person, and with null once it's done. */
  attention(need: NeedsYou | null): void;
}

/**
 * State and safety policy for one run of a job: settings, the limiter, page checks and the handling of each
 * action's outcome (`settle`). The runner builds one per start or resume.
 */
export class JobContext {
  /** Settings read when the run started (`init`); changes apply from the next run. */
  /** The defaults until `init` loads the person's settings. */
  settings: Settings = DEFAULT_SETTINGS;
  limiter!: Limiter;
  /** The account's handle without `@`, used in URLs and search queries; set by `connect`. */
  handle = '';
  /** Ids already handled in this run (acted on, kept, or skipped). */
  attempted = new Set<string>();
  /** Actions whose check before acting passed in this run (PLAYBOOK F1); each run checks again. */
  preflighted = new Set<ActionKind>();
  /** What this run's sample checks found (PLAYBOOK C5), for the health report. */
  samples: Omit<SampleTally, 'pending'> = { applied: 0, notApplied: 0, unclear: 0 };
  /** Warnings for the person when the job finishes, such as posts Xomoni can't see (PLAYBOOK E2, C6). */
  notes: string[] = [];
  /** When this run started (epoch ms): the health report counts X's signals from here. */
  private readonly runStart = Date.now();
  /** Read budget of the page the worker tab shows; scrolls spend it too. */
  private readBudget: BudgetId = 'userTimeline';
  private consecutiveFailures = 0;
  private repeatNeeds = 0;
  private progressAtLastNeed = -1;
  private outages = 0;
  /** This run has read a fresh load of X's Home, once X drew it (#377); `connect` loads it before anything else. */
  private homeRead = false;
  private outageSince = 0;
  private progressAtOutage = -1;
  /**
   * This run has its X window: its first `connect` found it open or opened it. From then on, no window means the
   * person closed it, and the run never opens another (#535).
   */
  private hasWindow = false;

  /** The X tab this run drives (a port; the dashboard's adapter is `worker-tab.ts`). */
  readonly xTab: XTab;
  /** Whether the person is away (a port; the dashboard's adapter is `presence.ts`). */
  private readonly presence: Presence;

  constructor(
    public job: Job,
    public signal: AbortSignal,
    private hooks: RunnerHooks,
    ports: EnginePorts,
  ) {
    this.xTab = ports.xTab;
    this.presence = ports.presence;
  }

  /**
   * Loads settings and seeds the limiter. Call before anything else. Refuses to run (blocked) without the
   * person's informed consent for the account, or while the risk ladder holds it back.
   */
  async init() {
    // Loaded first, so even a refused start respects the person's settings (notifications).
    this.settings = await getSettings();
    // Nothing acts on X before the person read the risks for this account (#24, PLAYBOOK C7).
    if (!(await hasConsent(this.job.accountId))) {
      throw new Stop(
        'blocked',
        'Read the risks for this X account first: press Start or Resume in the dashboard, then type I UNDERSTAND.',
      );
    }
    this.limiter = new Limiter(this.settings, this.job.accountId, this.signal, (reason, until) =>
      this.hooks.status(reason, until),
    );
    await this.limiter.init();
    // The risk ladder: a full stop or a resume lock ends the run before it touches X (PLAYBOOK §7).
    const blocked = riskBlock(this.limiter.risk);
    if (blocked) throw new Stop('blocked', blocked);
  }

  /**
   * The account health report for this run (#25): X's signals since the run started, the sample checks, the
   * notice X's page shows now (if the worker tab still answers) and the risk level afterwards.
   */
  async health(): Promise<JobHealth> {
    const { accountId } = this.job;
    const [events, pending, info] = await Promise.all([
      riskEvents(accountId),
      db.checks.where('[accountId+dueAt]').between([accountId, -Infinity], [accountId, Infinity]).count(),
      this.xTab.ping().catch(() => null),
    ]);
    const now = Date.now();
    return healthReport({
      risk: assessRisk(events, now),
      events: events.filter((e) => e.at >= this.runStart),
      checks: { ...this.samples, pending },
      notice: info?.restriction ?? (info?.locked ? 'X is asking you to unlock the account' : null),
      now,
    });
  }

  /** Records a risk event and returns the ladder's view afterwards. */
  private async risk(kind: RiskEventKind): Promise<RiskAssessment> {
    return assessRisk(await recordRisk(this.job.accountId, kind), Date.now());
  }

  /** Items settled plus posts looked at: it grows whenever the run gets anywhere. */
  private progress() {
    const { done, skipped, failed, scanned } = this.job.stats;
    return done + skipped + failed + scanned;
  }

  /** Logs a warning and keeps it for the job's final state, so a finished job doesn't read as all clear. */
  async note(message: string) {
    this.notes.push(message);
    await this.log('warn', 'system', message);
  }

  /** Throws `Aborted` if the person paused or cancelled. */
  checkpoint() {
    if (this.signal.aborted) throw new Aborted();
  }

  status(message: string) {
    this.hooks.status(message, null);
  }

  /** Saves the resume marker (`Job.phase`). */
  async setPhase(phase: string) {
    this.job.phase = phase;
    await this.save();
  }

  /** Writes the job to IndexedDB with a fresh `updatedAt`. */
  async save() {
    this.job.updatedAt = Date.now();
    await db.jobs.put(this.job);
  }

  /** Adds an activity log entry for this job. */
  log(
    level: LogLevel,
    action: ActionKind | 'system',
    message: string,
    targetId: string | null = null,
    outcome: Outcome | null = null,
  ) {
    return addLog({ accountId: this.job.accountId, jobId: this.job.id, level, action, targetId, outcome, message });
  }

  /**
   * Opens the worker if needed and verifies it is signed in to the right account. Reads the page only once X has
   * rendered it, so a notice X shows there (C3, C4) stops the job before anything else reaches X (#375). The first
   * time in a run, it then reads a fresh load of X's Home the same way, since X shows some notices there only (#377):
   * the X window it opened is on one; otherwise it loads Home at the reading pace (`openPage`). Opening the window is a
   * page load too, counted against the read caps and budget like any other.
   *
   * Only the run's first connection opens the window, when the job starts or resumes. A later one, after a wait,
   * throws `WorkerGone` when the window is gone: the person closed it, which pauses the job (#535).
   */
  async connect(): Promise<PageInfo> {
    this.status('Connecting to the X window…');
    const opened = (await this.xTab.current()) == null;
    if (opened) {
      if (this.hasWindow) throw new WorkerGone();
      await this.xTab.open();
      this.limiter.after('read', 'done', readBudgetFor(HOME_URL));
    }
    this.hasWindow = true;
    await this.xTab.keepLoaded();
    const account = await db.accounts.get(this.job.accountId);
    this.handle ||= account?.handle ?? '';
    // A page that needs the person or shows a notice is judged where it is, before anything is loaded.
    let info = await this.clearAndAssert(await this.rendered(await this.xTab.waitReady(this.signal)));
    if (!this.homeRead) {
      if (!opened || info.path !== new URL(HOME_URL).pathname) info = await this.openPage(HOME_URL);
      this.homeRead = true;
    }
    this.handle = info.handle || this.handle;
    // The handle goes into post URLs and decides which posts are the person's own (#144).
    if (!isHandle(this.handle))
      throw new Stop('blocked', 'Could not determine your @handle from X. Open your profile once in the X window.');
    return info;
  }

  /**
   * The X window's page once X has rendered it far enough to read (`PageInfo.rendered`), starting from `info`. The
   * content script answers from the start of a page load, while X still shows its empty shell, where no notice can be
   * read yet: judged then, a page with X's notice of a limited account would pass (#375). A page that needs the person,
   * or already shows a notice, is returned at once: neither lets the job act. Throws `NotReady` when X hasn't rendered
   * the page in `RENDER_TIMEOUT_MS`, so the runner waits it out without acting.
   */
  private async rendered(info: PageInfo): Promise<PageInfo> {
    const deadline = Date.now() + RENDER_TIMEOUT_MS;
    while (!info.rendered && !info.restriction && !pageNeed(info, this.job.accountId)) {
      if (Date.now() >= deadline) throw new NotReady('X’s page did not finish loading in the X window');
      await sleep(RENDER_CHECK_MS, this.signal);
      // A page that is reloading doesn't answer; look again.
      info = (await this.xTab.ping()) ?? info;
    }
    return info;
  }

  /**
   * Login, X checks and account switches all need the person, not a retry. A suspension or limitation
   * notice on the page stops the job: waiting can't fix it (PLAYBOOK C3, C4).
   */
  assertPage(info: PageInfo) {
    if (info.restriction) {
      throw new Stop(
        'blocked',
        `X shows a restriction on this account: “${info.restriction}”. ${RESTRICTED_ADVICE}`,
        /suspend/i.test(info.restriction) ? 'suspended' : 'restricted',
      );
    }
    // X's session cookie is shared by every x.com tab, so switching accounts anywhere switches the worker too.
    const need = pageNeed(info, this.job.accountId);
    if (need) throw new NeedsYou(need, needMessage(need, this.handle));
  }

  /**
   * Waits — without acting — until the person has done what X asked for in the
   * worker window. Pauses the job if that takes longer than an hour.
   */
  async waitForYou(request: NeedsYou) {
    // A window covered again and again is not X asking again; each wait still ends after an hour.
    if (request.need !== 'hidden') {
      const progress = this.progress();
      this.repeatNeeds = progress === this.progressAtLastNeed ? this.repeatNeeds + 1 : 1;
      this.progressAtLastNeed = progress;
      if (this.repeatNeeds > MAX_REPEAT_NEEDS) {
        throw new Stop(
          'blocked',
          `X keeps asking for the same thing: ${request.message} Check the X window, then resume.`,
        );
      }
    }

    this.job.state = 'waiting';
    this.job.stateReason = request.message;
    await this.save();
    await this.log('warn', 'system', `Waiting for you: ${request.message}`);
    this.hooks.attention(request);

    // An error code alone doesn't put X's prompt on screen; a fresh load does.
    if (request.fromAction) await this.xTab.navigate('https://x.com/home', this.signal).catch(rethrowIfStopped);

    const hidden = request.need === 'hidden';
    const deadline = Date.now() + (hidden ? WAIT_FOR_WINDOW_MS : WAIT_FOR_YOU_MS);
    let settledSince = 0;
    let raisedAt = 0;
    while (!settledSince || Date.now() - settledSince < SETTLED_MS) {
      if (Date.now() > deadline) {
        throw new Stop(
          'paused',
          `Waited ${hidden ? 'a day' : 'an hour'} for you. ${request.message} Then resume the job.`,
        );
      }
      await sleep(1500, this.signal);
      if (hidden && this.settings.whileAway && Date.now() - raisedAt >= RAISE_EVERY_MS) {
        if (await this.presence.away(AWAY_SECONDS)) {
          raisedAt = Date.now();
          await this.xTab.focus().catch(() => {});
          await this.log('info', 'system', 'You’re away: brought the X window forward to continue');
        }
      }
      const info = await this.xTab.ping();
      settledSince = info && !pageNeed(info, this.job.accountId) ? settledSince || Date.now() : 0;
    }

    this.job.state = 'running';
    this.job.stateReason = '';
    await this.save();
    await this.log('success', 'system', 'X is ready again — continuing');
    this.hooks.attention(null);
    if (request.need === 'verify') {
      // After an X check or a lock, rest 60–90 minutes before acting again (PLAYBOOK C2).
      this.limiter.easeIn();
      await this.limiter.cooldown(Date.now() + randomBetween(60, 90) * 60_000, 'Resting after X’s check (60–90 min)');
    } else {
      await this.limiter.cooldown(Date.now() + randomBetween(10, 20) * 1000, 'Continuing shortly');
    }
  }

  /**
   * Waits out an interruption without counting a failure (PLAYBOOK F5, F6). Offline, it checks every 10 s
   * until the browser is back online. A worker tab Chrome unloaded is reloaded by `connect` right away, the
   * first time. Otherwise it waits 1, 2, 4 … up to 30 minutes, doubling while nothing moves. Pauses the job
   * after three hours without progress.
   */
  async waitOut(err: Interrupted | NotReady) {
    const progress = this.progress();
    if (progress !== this.progressAtOutage) {
      this.progressAtOutage = progress;
      this.outages = 0;
      this.outageSince = Date.now();
    }
    this.outages++;
    const giveUpIfTooLong = () => {
      if (Date.now() - this.outageSince >= OUTAGE_LIMIT_MS) {
        throw new Stop(
          'paused',
          `${err.message}, and nothing worked for three hours. Resume when X and your connection work again.`,
        );
      }
    };
    giveUpIfTooLong();
    await this.log('warn', 'system', `${err.message}. Waiting; nothing is counted as failed`);

    if (!online()) {
      while (!online()) {
        giveUpIfTooLong();
        await this.limiter.cooldown(Date.now() + ONLINE_CHECK_MS, 'Waiting for the internet connection');
      }
      await this.limiter.cooldown(Date.now() + randomBetween(20, 40) * 1000, 'Back online — continuing shortly');
      return;
    }
    if (this.outages === 1 && (await this.xTab.discarded())) {
      await this.log('info', 'system', 'Chrome unloaded the X tab to save memory; reloading it');
      return;
    }
    const minutes = backoffMinutes(this.outages);
    const what =
      err instanceof Interrupted && err.kind === 'outage' ? 'X is having trouble' : 'The X page stopped answering';
    await this.limiter.cooldown(
      Date.now() + minutes * 60_000 * randomBetween(1, 1.2),
      `${what} — trying again in about ${minutes} min`,
    );
  }

  /** Re-checks lock / login / account right before an action, closing a pop-up X put over the page first. */
  async verifyPage() {
    const info = await this.xTab.ping();
    if (info) await this.clearAndAssert(info);
  }

  /**
   * Closes a pop-up X put over the page (PLAYBOOK F3), then checks the page as `assertPage` does; a pop-up that
   * stays needs the person. Never on a page that already needs them (X's login and checks are pop-ups too),
   * and never when it shows a restriction: that notice stops the job instead.
   */
  private async clearAndAssert(info: PageInfo): Promise<PageInfo> {
    if (info.obstructed && !info.restriction && !pageNeed({ ...info, obstructed: false }, this.job.accountId)) {
      const { clear, what } = await this.xTab.send({ cmd: 'clearPage' });
      await this.log(
        clear ? 'info' : 'warn',
        'system',
        clear ? `Closed a pop-up on X’s page: ${what}` : `A pop-up on X’s page didn’t close: ${what}`,
      );
      info = (await this.xTab.ping()) ?? info;
    }
    this.assertPage(info);
    return info;
  }

  /** Leaves an item untouched without counting it as a failure. */
  async leaveAlone(item: Pick<Item, 'id'>, message: string) {
    this.attempted.add(item.id);
    await this.log('info', 'system', `Left alone: ${message}`, item.id, 'skipped');
  }

  /** Paced navigation, counted against the page-load caps and the read budget of the page (one fifth of X's quota). */
  async navigate(url: string) {
    this.checkpoint();
    // Offline, a page load would only show Chrome's error page.
    if (!online()) throw new Interrupted('offline', 'The internet connection dropped');
    this.readBudget = readBudgetFor(url);
    await this.limiter.before('read', this.readBudget);
    this.status(`Opening ${url.replace('https://x.com', '')}`);
    let info = await this.xTab.navigate(url, this.signal);
    this.limiter.after('read', 'done', this.readBudget);
    info = await this.clearAndAssert(info);
    try {
      const content = await this.xTab.send({ cmd: 'waitContent', timeoutMs: 20_000 });
      this.limiter.seen(content.count);
      // Read again now that X has rendered the page: a notice X shows with its content stops the job before it scrolls
      // or acts here (#375), and no posts can mean X moved the page to its login or a check…
      await this.verifyPage();
      if (content.kind !== 'tweets') {
        // …or that X or the connection failed, which says nothing about the posts.
        const kind = interruptionOf(content.http, online());
        if (kind === 'outage') throw new Interrupted(kind, `X answered HTTP ${content.http} for this page`);
        if (kind) throw new Interrupted(kind, 'The page got no answer from X; the connection may have dropped');
      }
      return content;
    } catch (err) {
      if (!(err instanceof NotReady)) throw err;
      // The page reloaded while loading — X redirecting to its login or a check page does that.
      this.assertPage(await this.xTab.waitReady(this.signal, info.bootId));
      throw err;
    }
  }

  /**
   * Paced load of an X page that shows no posts, such as X's archive page (#186) or Home (#377): counted like
   * `navigate`, then, once X has drawn it, checked for X's notices, login, X's checks (including X asking for the
   * password) and pop-ups, without waiting for posts.
   */
  async openPage(url: string): Promise<PageInfo> {
    this.checkpoint();
    if (!online()) throw new Interrupted('offline', 'The internet connection dropped');
    this.readBudget = readBudgetFor(url);
    await this.limiter.before('read', this.readBudget);
    this.status(`Opening ${url.replace('https://x.com', '')}`);
    const info = await this.xTab.navigate(url, this.signal);
    this.limiter.after('read', 'done', this.readBudget);
    return this.clearAndAssert(await this.rendered(info));
  }

  /**
   * Whether X refused the current page for its quota since `since` (epoch ms): a 429, or nothing remaining, on
   * any request of the page's read budget. Returns it as a `rate_limited` result for `settle`, or null. X's
   * answer may be stored a moment after the page shows its error, so this looks for up to two seconds.
   */
  async pageRateLimit(since: number): Promise<ActionResult | null> {
    const budget = BUDGETS[this.readBudget];
    for (let look = 0; look < 4; look++) {
      for (const op of budget.ops) {
        const obs = await db.limits.get(`${this.job.accountId}:${op}`);
        if (quotaHit(obs, since)) {
          // A refusal X's 15-minute window doesn't explain looks like its daily view cap (PLAYBOOK A4).
          const learned = unexplainedRefusal(obs) ? await this.limiter.learnViewCap() : null;
          if (learned) {
            await this.log(
              'warn',
              'read',
              `X refused a page after ${learned.seen.toLocaleString()} posts seen in 24 hours without saying why. ` +
                `Taken as X’s daily view cap: Xomoni now stops at ${learned.cap.toLocaleString()} posts a day for this account.`,
            );
          }
          return { outcome: 'rate_limited', resetAt: obs.reset, message: `${budget.label}: X’s rate limit reached` };
        }
      }
      await sleep(500, this.signal);
    }
    return null;
  }

  /**
   * Paced scroll in the worker page; it loads more of the current page, so it spends that page's read budget. A
   * scroll that showed nothing new because X refused it for its quota goes through `settle` like a refused page: on
   * the risk ladder, and a wait for X's reset (#392).
   */
  async scroll() {
    this.checkpoint();
    await this.limiter.before('read', this.readBudget);
    const since = Date.now();
    const result = await this.xTab.send({ cmd: 'scroll' });
    this.limiter.after('read', 'done', this.readBudget);
    this.limiter.seen(result.added);
    if (result.added === 0) {
      const rateLimit = await this.pageRateLimit(since);
      if (rateLimit) await this.settle('read', null, rateLimit);
    }
    return result;
  }

  /**
   * Applies the safety policy to an action result. Returns true when the item is
   * settled (done / kept / gone) and false when it should be retried.
   */
  async settle(action: ActionKind, item: Pick<Item, 'key' | 'id'> | null, result: ActionResult): Promise<boolean> {
    const { outcome } = result;
    this.limiter.after(action, outcome);
    const target = item?.id ?? null;
    const detail = result.message ? ` — ${result.message}` : '';
    // Only settled items are excluded from the rest of this job; retries keep them eligible.
    const markTried = (patch: Partial<Item> = {}) =>
      item ? db.items.update(item.key, { lastJobId: this.job.id, ...patch }) : Promise.resolve(0);

    switch (outcome) {
      case 'done':
        this.consecutiveFailures = 0;
        this.job.stats.done++;
        await markTried({ status: 'deleted', statusAt: Date.now() });
        await this.log(
          'success',
          action,
          result.message ? `${VERB[action]} (${result.message})` : VERB[action],
          target,
          outcome,
        );
        await this.save();
        return true;

      case 'not_found':
      case 'already':
        this.consecutiveFailures = 0;
        this.job.stats.skipped++;
        // Reported apart (PLAYBOOK E6): likes and reposts of posts X no longer shows.
        if (result.unavailable) this.job.stats.unavailable = (this.job.stats.unavailable ?? 0) + 1;
        // An "already" unlike is a ghost like: still in X's history, just not shown.
        await markTried(outcome === 'not_found' || action !== 'unlike' ? { status: 'gone', statusAt: Date.now() } : {});
        await this.log('info', action, `Skipped${detail}`, target, outcome);
        await this.save();
        return true;

      case 'skipped':
        // Xomoni refused to act itself: not the person's post, or not an X id (#144). Left alone, never failed.
        this.job.stats.skipped++;
        await markTried();
        await this.log('warn', action, `Left alone${detail}`, target, outcome);
        await this.save();
        return true;

      case 'rate_limited': {
        // Two rate limits within an hour put the account on the Retreat rung: stop instead of waiting.
        const blocked = riskBlock(await this.risk('rate_limited'));
        if (blocked) throw new Stop('blocked', blocked);
        // X's reset time plus 30–90 s, so the next request never lands right on the edge of X's window.
        // A reset more than a day ahead is wrong or forged; it is cut to a day (#145).
        const resetAt = capReset(result.resetAt ?? null, Date.now());
        const until =
          resetAt && resetAt > Date.now()
            ? resetAt + randomBetween(30_000, 90_000)
            : Date.now() + randomBetween(15, 20) * 60_000;
        await this.log(
          'warn',
          action,
          `X rate limit hit; resuming at ${new Date(until).toLocaleTimeString()}`,
          target,
          outcome,
        );
        await this.limiter.cooldown(until, 'X rate limit — waiting for the window to reset');
        return false;
      }

      case 'daily_limit': {
        const until = Date.now() + DAY + randomBetween(5, 30) * 60_000;
        await this.log('warn', action, 'X daily limit reached; waiting ~24h', target, outcome);
        await this.limiter.cooldown(until, 'X daily limit — waiting about 24 hours');
        return false;
      }

      case 'automation_flag': {
        await this.log('error', action, `X flagged this activity as automated${detail}`, target, outcome);
        const risk = await this.risk('automation_flag');
        throw new Stop(
          'blocked',
          riskBlock(risk) ??
            'X flagged the activity as automated (error 226). Stop for several hours, use X normally, then resume.',
        );
      }

      case 'suspended':
        await this.log('error', action, `Account suspended${detail}`, target, outcome);
        await this.risk('suspended');
        throw new Stop(
          'blocked',
          'X suspended this account (code 64). Waiting can’t fix this, so Xomoni stopped and won’t continue on its own. Check X for details.',
        );

      case 'restricted':
        await this.log('error', action, `X refused the action${detail}`, target, outcome);
        await this.risk('restricted');
        throw new Stop('blocked', `X refused the action${detail}. ${RESTRICTED_ADVICE}`);

      case 'locked': {
        await this.log('error', action, `Account locked${detail}`, target, outcome);
        const blocked = riskBlock(await this.risk('lock'));
        if (blocked) throw new Stop('blocked', blocked);
        throw new NeedsYou('verify', needMessage('verify', this.handle), true);
      }

      case 'logged_out':
        await this.log('error', action, `Logged out${detail}`, target, outcome);
        throw new NeedsYou('login', needMessage('login', this.handle), true);

      default: {
        // A dropped connection or an X server error says nothing about the post (PLAYBOOK F6).
        const kind = interruptionOf(result.http, online());
        if (kind) {
          const message =
            kind === 'outage' ? `X answered HTTP ${result.http}` : 'X did not answer; the connection may have dropped';
          // Logged with its outcome so later runs count the request against X's quota; the post is not failed.
          await this.log('warn', action, `${message} — not counted as failed`, target, outcome);
          throw new Interrupted(kind, message);
        }
        // In a hidden window X's menus don't finish opening or closing: that is Chrome, not the post (#118).
        if ((await this.xTab.ping())?.hidden) {
          await this.log('warn', action, `Not counted as failed: the X window was hidden${detail}`, target, outcome);
          throw new NeedsYou('hidden', needMessage('hidden', this.handle));
        }
        this.consecutiveFailures++;
        this.job.stats.failed++;
        await markTried();
        await this.log('error', action, `Failed${detail}`, target, outcome);
        await this.save();
        if (this.consecutiveFailures >= this.settings.maxConsecutiveFailures) {
          throw new Stop(
            'paused',
            `${this.consecutiveFailures} failures in a row. X may have changed its page, or the X window is not visible. Check it, then resume.`,
          );
        }
        return true;
      }
    }
  }
}

/** A failed reload while waiting is fine (the person may be mid-login); a closed window or Pause is not. */
function rethrowIfStopped(err: unknown) {
  if (err instanceof Aborted || err instanceof WorkerGone) throw err;
}

const VERB: Record<ActionKind, string> = {
  delete: 'Deleted',
  unretweet: 'Undid repost',
  unlike: 'Unliked',
  relike: 'Removed ghost like',
  read: 'Loaded page',
};
