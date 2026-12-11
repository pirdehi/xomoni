// One heavy run at a time on a developer's computer (#649): the full `npm run verify`, the website's and the extension's
// browser tests, and `next build`. Several sessions and agents share one laptop; two such runs at once pushed its load
// past twice its cores on 2026-12-11, and tests timed out that pass alone. Each heavy run takes this lock first. The
// others wait in a queue, first come first served, and say who holds it; a holder that died (its process is gone) is
// taken over. In CI and on Vercel it does nothing: each job has a computer of its own.
//
// The lock is machine-wide, in ~/.cache/xomoni/heavy-run (or $XDG_CACHE_HOME/xomoni/heavy-run; XOMONI_HEAVY_LOCK_DIR for
// another place), so every checkout and worktree of the repository shares it:
//   lock       the holder, as JSON: its token, pid, label, folder and start. Made with link(2), which fails when it exists.
//   queue/     one ticket per waiting run, named by when it arrived; the first live ticket goes next.
//   breaking/  held, briefly, by the one run that removes a dead holder's lock.
// A run inside a heavy run (the build that Playwright's web server starts, a worker) finds its holder's token in
// XOMONI_HEAVY_LOCK_HELD and goes ahead. Synchronous, with no dependency, so Playwright's configs and verify can use it.
// tooling/heavy-lock.test.mjs tests it; tooling/heavy-run.mjs runs a command under it.
import { randomBytes } from 'node:crypto';
import {
  linkSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  rmdirSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { homedir, hostname } from 'node:os';
import { join } from 'node:path';

/** The variable a holder hands its children: its token, so a heavy run it starts doesn't wait for it. */
export const HELD_ENV = 'XOMONI_HEAVY_LOCK_HELD';

/** How often a waiting run looks again, in milliseconds. */
export const POLL_MS = 2000;

/** How long a `breaking/` folder may stay before it counts as left behind by a run that died while breaking. */
export const BREAKING_STALE_MS = 30_000;

/** The folder of the lock: XOMONI_HEAVY_LOCK_DIR, else xomoni/heavy-run in the user's cache. */
export function lockDir(env = process.env) {
  if (env.XOMONI_HEAVY_LOCK_DIR) return env.XOMONI_HEAVY_LOCK_DIR;
  return join(env.XDG_CACHE_HOME || join(homedir(), '.cache'), 'xomoni', 'heavy-run');
}

/** Why the lock does nothing here, or null: in CI (`CI`) and on Vercel (`VERCEL`) each run has a computer of its own. */
export function skipReason(env = process.env) {
  if (env.CI && env.CI !== 'false' && env.CI !== '0') return 'CI';
  if (env.VERCEL) return 'Vercel';
  return null;
}

/** Whether the process `pid` is alive on this computer: `kill -0` succeeds, or is refused for another user's process. */
export function isAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error?.code === 'EPERM';
  }
}

/** Blocks the thread for `ms` milliseconds, without spinning. */
export function sleepSync(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

/** The JSON in `path`, or null when it is gone or half written. */
function readJson(path) {
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    return null;
  }
}

/** The holder of the lock in `dir`, as written in its `lock` file, or null when it is free. */
export function holder(dir) {
  return readJson(join(dir, 'lock'));
}

/** The live tickets in `dir`'s queue, oldest first; the tickets of runs that died are removed. */
function liveTickets(dir) {
  const queue = join(dir, 'queue');
  const names = (() => {
    try {
      return readdirSync(queue)
        .filter((name) => !name.startsWith('.'))
        .sort();
    } catch {
      return [];
    }
  })();
  return names.filter((name) => {
    const ticket = readJson(join(queue, name));
    if (ticket && isAlive(ticket.pid)) return true;
    // A ticket being written has no JSON yet: keep it unless its run is gone.
    const pid = Number(name.split('-')[1]);
    if (!ticket && isAlive(pid)) return true;
    rmSync(join(queue, name), { force: true });
    return false;
  });
}

/** A line about `owner` for people: what runs, its process, where and since when. */
export function describeHolder(owner) {
  const since = new Date(owner.started).toLocaleTimeString();
  return `${owner.label} (pid ${String(owner.pid)}, in ${owner.cwd}, since ${since})`;
}

/**
 * Removes the lock of a holder that died, if it is still the one with `token`: only one run at a time does this, the
 * one that made `breaking/`, so no two runs remove each other's fresh locks. Returns whether it removed it.
 */
function breakStale(dir, token, now) {
  const breaking = join(dir, 'breaking');
  try {
    mkdirSync(breaking);
  } catch (error) {
    if (error?.code !== 'EEXIST') throw error;
    try {
      if (now() - statSync(breaking).mtimeMs > BREAKING_STALE_MS) rmdirSync(breaking);
    } catch {
      // Another run removed it first.
    }
    return false;
  }
  try {
    const owner = holder(dir);
    if (owner?.token !== token || isAlive(owner.pid)) return false;
    unlinkSync(join(dir, 'lock'));
    return true;
  } finally {
    rmdirSync(breaking);
  }
}

/**
 * Takes the lock for `label`, waiting in the queue while another run holds it; returns `{ token, release }`, or null
 * when it does nothing (in CI, on Vercel, or inside a run that holds it). `release` gives it back once; the caller
 * calls it when the heavy work ends. `options` are for the tests: `env`, `dir`, `pid`, `cwd`, `poll` (ms),
 * `now()` and `sleep(ms)`, and `log(line)`, where the waiting lines go (stderr).
 */
export function acquire(label, options = {}) {
  const env = options.env ?? process.env;
  const log = options.log ?? ((line) => process.stderr.write(`${line}\n`));
  const sleep = options.sleep ?? sleepSync;
  const now = options.now ?? Date.now;
  const pid = options.pid ?? process.pid;
  const poll = options.poll ?? POLL_MS;
  if (skipReason(env)) return null;
  const dir = options.dir ?? lockDir(env);
  if (env[HELD_ENV] && holder(dir)?.token === env[HELD_ENV]) return null;

  const token = `${hostname()}-${String(pid)}-${randomBytes(6).toString('hex')}`;
  const owner = { token, pid, label, cwd: options.cwd ?? process.cwd(), started: now() };
  try {
    mkdirSync(join(dir, 'queue'), { recursive: true });
  } catch (error) {
    log(`heavy-run: can't use the lock in ${dir} (${error?.code ?? error}); running without it.`);
    return null;
  }
  const ticket = join(dir, 'queue', `${String(owner.started).padStart(15, '0')}-${String(pid)}-${token.slice(-12)}`);
  writeFileSync(ticket, JSON.stringify(owner));
  const draft = join(dir, `.lock-${token}`);
  writeFileSync(draft, JSON.stringify(owner));

  let said = '';
  let saidAt = 0;
  try {
    for (;;) {
      const current = holder(dir);
      if (current && !isAlive(current.pid)) {
        if (breakStale(dir, current.token, now))
          log(`heavy-run: freed the lock of ${describeHolder(current)}, whose process has ended.`);
        else sleep(Math.min(poll, 200));
        continue;
      }
      const tickets = liveTickets(dir);
      const ahead = tickets.indexOf(ticket.slice(join(dir, 'queue').length + 1));
      if (!current && ahead <= 0) {
        try {
          linkSync(draft, join(dir, 'lock'));
          return grant(dir, token, ticket, log);
        } catch (error) {
          if (error?.code !== 'EEXIST') throw error;
          continue;
        }
      }
      const line = current
        ? `heavy-run: ${label} waits for ${describeHolder(current)}${ahead > 0 ? `, behind ${String(ahead)} more in the queue` : ''}.`
        : `heavy-run: ${label} waits behind ${String(ahead)} run${ahead === 1 ? '' : 's'} in the queue.`;
      if (line !== said || now() - saidAt > 60_000) {
        log(`${line} One heavy run at a time on this computer (CONTRIBUTING.md).`);
        said = line;
        saidAt = now();
      }
      sleep(poll);
    }
  } finally {
    rmSync(draft, { force: true });
    rmSync(ticket, { force: true });
  }
}

/** The holder's handle: its token, and `release`, which frees the lock if this run still holds it. */
function grant(dir, token, ticket, log) {
  rmSync(ticket, { force: true });
  let released = false;
  return {
    token,
    release() {
      if (released) return;
      released = true;
      if (holder(dir)?.token === token) rmSync(join(dir, 'lock'), { force: true });
      else log('heavy-run: the lock was no longer this run’s when it ended.');
    },
  };
}

/**
 * Takes the lock for the rest of this process: hands its token to the children (so a heavy run they start goes ahead)
 * and gives it back when the process exits. A process killed outright leaves its lock behind, and the next run takes
 * it over as its holder's process is gone. Returns the handle, or null when it does nothing.
 */
export function holdUntilExit(label, options = {}) {
  const handle = acquire(label, options);
  if (!handle) return null;
  process.env[HELD_ENV] = handle.token;
  process.once('exit', () => handle.release());
  return handle;
}
