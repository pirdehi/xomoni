// Tests for the lock that lets one heavy run at a time use a developer's computer (#649): tooling/heavy-lock.mjs, and
// tooling/heavy-run.mjs, which runs a command under it. Other processes play the other runs: they hold the lock, wait for
// it, or die holding it, in a lock folder of the test's own.
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { setTimeout as wait } from 'node:timers/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { HELD_ENV, acquire, describeHolder, holder, isAlive, lockDir, skipReason } from './heavy-lock.mjs';

const TOOLING = resolve(dirname(fileURLToPath(import.meta.url)));
const LIB = join(TOOLING, 'heavy-lock.mjs');
/** An environment that is no CI and no Vercel, as on a developer's computer. */
const LOCAL = { PATH: process.env.PATH, HOME: homedir() };

let dir;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'xomoni-heavy-'));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

/** Options for `acquire` in this test's folder, with the waiting lines collected in `lines`. */
function options(lines = [], extra = {}) {
  return { env: LOCAL, dir, poll: 50, log: (line) => lines.push(line), ...extra };
}

/**
 * Another run, in a process of its own: it takes the lock as `label`, writes `<label>.got` when it has it, holds it
 * `holdMs`, then gives it back and exits; with `holdMs` null it holds it until it is killed.
 */
function otherRun(label, holdMs) {
  // A fixed script: its inputs come from the environment, so nothing is pasted into the code it runs.
  const script = `
    import { writeFileSync } from 'node:fs';
    const { XOMONI_TEST_LIB: lib, XOMONI_TEST_LABEL: label, XOMONI_TEST_DIR: dir, XOMONI_TEST_GOT: got, XOMONI_TEST_HOLD: hold } = process.env;
    const { acquire } = await import(lib);
    const handle = acquire(label, { dir, poll: 50, log: () => {} });
    writeFileSync(got, String(Date.now()));
    if (hold) setTimeout(() => { handle.release(); process.exit(0); }, Number(hold));
    else setInterval(() => {}, 1000);
  `;
  const env = {
    ...LOCAL,
    XOMONI_TEST_LIB: pathToFileURL(LIB).href,
    XOMONI_TEST_LABEL: label,
    XOMONI_TEST_DIR: dir,
    XOMONI_TEST_GOT: join(dir, `${label}.got`),
    XOMONI_TEST_HOLD: holdMs === null ? '' : String(holdMs ?? 0),
  };
  return spawn(process.execPath, ['--input-type=module', '-e', script], { env, stdio: 'ignore' });
}

/** Waits until `path` exists, or fails after 10 seconds. */
async function until(path) {
  for (let i = 0; i < 200; i++) {
    if (existsSync(path)) return;
    await wait(50);
  }
  assert.fail(`${path} never appeared`);
}

/** The exit of `child`, as a promise. */
const exited = (child) => new Promise((done) => (child.exitCode !== null ? done() : child.once('exit', done)));

/** The pid of a process that has ended. */
function deadPid() {
  const { pid } = spawnSync(process.execPath, ['-e', '']);
  assert.equal(isAlive(pid), false);
  return pid;
}

describe('where the lock is, and where it does nothing', () => {
  it('lives in the cache of the user, so every checkout and worktree shares it', () => {
    assert.equal(lockDir({ XOMONI_HEAVY_LOCK_DIR: '/x/lock' }), '/x/lock');
    assert.equal(lockDir({ XDG_CACHE_HOME: '/cache' }), join('/cache', 'xomoni', 'heavy-run'));
    assert.equal(lockDir({}), join(homedir(), '.cache', 'xomoni', 'heavy-run'));
  });

  it('does nothing in CI or on Vercel, where each run has a computer of its own', () => {
    assert.equal(skipReason({ CI: 'true' }), 'CI');
    assert.equal(skipReason({ CI: '1' }), 'CI');
    assert.equal(skipReason({ VERCEL: '1' }), 'Vercel');
    assert.equal(skipReason({}), null);
    assert.equal(skipReason({ CI: 'false' }), null);
    assert.equal(skipReason({ CI: '0' }), null);
    for (const env of [{ CI: 'true' }, { VERCEL: '1' }]) {
      assert.equal(acquire('npm run verify', { ...options(), env }), null);
      assert.equal(existsSync(join(dir, 'queue')), false, 'it touches nothing');
    }
  });

  it("runs without the lock, and says so, when its folder can't be made", () => {
    const file = join(dir, 'a-file');
    writeFileSync(file, '');
    const lines = [];
    assert.equal(acquire('next build', { ...options(lines), dir: join(file, 'lock') }), null);
    assert.match(lines.join('\n'), /can't use the lock in .*; running without it/);
  });
});

describe('taking and giving back the lock', () => {
  it('takes a free lock at once, says who holds it, and gives it back once', () => {
    const lines = [];
    const handle = acquire('npm run verify', options(lines, { cwd: '/work/xomoni' }));
    assert.ok(handle);
    const owner = holder(dir);
    assert.equal(owner.token, handle.token);
    assert.equal(owner.pid, process.pid);
    assert.equal(owner.label, 'npm run verify');
    assert.equal(owner.cwd, '/work/xomoni');
    assert.match(describeHolder(owner), /^npm run verify \(pid \d+, in \/work\/xomoni, since .+\)$/);
    assert.deepEqual(lines, [], 'nothing to say when nobody waits');
    handle.release();
    assert.equal(holder(dir), null);
    handle.release();
    assert.equal(holder(dir), null);
    assert.deepEqual(readdirSync(join(dir, 'queue')), [], 'no ticket left');
  });

  it('goes ahead inside a run that holds it, as the build Playwright starts does', () => {
    const outer = acquire('website browser tests', options());
    try {
      const env = { ...LOCAL, [HELD_ENV]: outer.token };
      assert.equal(acquire('next build', options([], { env })), null);
      assert.equal(holder(dir).token, outer.token, 'the outer run still holds it');
    } finally {
      outer.release();
    }
  });

  it("doesn't take a token that is no longer the holder's as leave to go ahead", () => {
    const handle = acquire('next build', options([], { env: { ...LOCAL, [HELD_ENV]: 'an-old-token' } }));
    assert.ok(handle, 'the lock was free, so it takes it');
    handle.release();
  });

  it("leaves a lock that is another run's when it ends", () => {
    const lines = [];
    const handle = acquire('next build', options(lines));
    rmSync(join(dir, 'lock'));
    writeFileSync(
      join(dir, 'lock'),
      JSON.stringify({ token: 'other', pid: process.pid, label: 'x', cwd: '/', started: 0 }),
    );
    handle.release();
    assert.equal(holder(dir).token, 'other');
    assert.match(lines.join('\n'), /no longer this run’s/);
  });
});

describe('waiting', () => {
  it('waits while another run holds it, says who, and takes it when that run ends', async () => {
    const other = otherRun('website-tests', 1500);
    try {
      await until(join(dir, 'website-tests.got'));
      const lines = [];
      const started = Date.now();
      const handle = acquire('npm run verify', options(lines));
      assert.ok(Date.now() - started >= 500, 'it waited');
      assert.match(
        lines[0],
        new RegExp(
          `^heavy-run: npm run verify waits for website-tests \\(pid ${String(other.pid)}, in .+, since .+\\)\\.`,
        ),
      );
      assert.match(lines[0], /One heavy run at a time on this computer \(CONTRIBUTING\.md\)\.$/);
      assert.equal(lines.length, 1, 'the same line only once');
      assert.equal(holder(dir).token, handle.token);
      handle.release();
    } finally {
      other.kill();
      await exited(other);
    }
  });

  it('serves the queue first come, first served', async () => {
    const first = otherRun('holder', 1500);
    let second;
    try {
      await until(join(dir, 'holder.got'));
      second = otherRun('first-in-queue', 300);
      // The second run's ticket is in the queue before this one's.
      for (let i = 0; i < 200 && readdirSync(join(dir, 'queue')).length === 0; i++) await wait(50);
      const lines = [];
      const handle = acquire('last-in-queue', options(lines));
      assert.ok(existsSync(join(dir, 'first-in-queue.got')), 'the run that came first had it first');
      assert.match(lines.join('\n'), /behind 1 more in the queue|waits behind 1 run in the queue/);
      handle.release();
    } finally {
      for (const child of [first, second].filter(Boolean)) {
        child.kill();
        await exited(child);
      }
    }
  });

  it("forgets the ticket of a waiting run that died, so the queue doesn't stall", () => {
    mkdirSync(join(dir, 'queue'), { recursive: true });
    const pid = deadPid();
    writeFileSync(
      join(dir, 'queue', `000000000000001-${String(pid)}-dead`),
      JSON.stringify({ token: 'dead', pid, label: 'a run that died waiting', cwd: '/', started: 1 }),
    );
    const handle = acquire('npm run verify', options());
    assert.ok(handle);
    assert.equal(existsSync(join(dir, 'queue', `000000000000001-${String(pid)}-dead`)), false);
    handle.release();
  });
});

describe('a holder that died', () => {
  it('is taken over: its process is gone, so its lock is freed and the waiting run takes it', async () => {
    const other = otherRun('crashed-tests', null);
    await until(join(dir, 'crashed-tests.got'));
    other.kill('SIGKILL');
    await exited(other);
    assert.equal(holder(dir).label, 'crashed-tests', 'its lock was left behind');
    const lines = [];
    const handle = acquire('npm run verify', options(lines));
    assert.match(
      lines.join('\n'),
      new RegExp(`freed the lock of crashed-tests \\(pid ${String(other.pid)}, .+\\), whose process has ended`),
    );
    assert.equal(holder(dir).token, handle.token);
    handle.release();
  });

  it('is taken over when its lock names a process that no longer exists', () => {
    const pid = deadPid();
    writeFileSync(
      join(dir, 'lock'),
      JSON.stringify({ token: 'stale', pid, label: 'next build', cwd: '/', started: 1 }),
    );
    const handle = acquire('npm run verify', options());
    assert.ok(handle);
    assert.notEqual(holder(dir).token, 'stale');
    handle.release();
  });

  it('is not taken over while another run is freeing it, and a breaking folder left behind is cleared', () => {
    const pid = deadPid();
    writeFileSync(
      join(dir, 'lock'),
      JSON.stringify({ token: 'stale', pid, label: 'next build', cwd: '/', started: 1 }),
    );
    mkdirSync(join(dir, 'breaking'));
    let clock = Date.now();
    let sleeps = 0;
    const handle = acquire(
      'npm run verify',
      options([], {
        now: () => clock,
        sleep: () => {
          sleeps++;
          clock += 40_000;
        },
      }),
    );
    assert.ok(sleeps >= 1, 'it waited for the other run first');
    assert.ok(handle);
    assert.equal(existsSync(join(dir, 'breaking')), false);
    handle.release();
  });
});

describe('tooling/heavy-run.mjs', () => {
  const RUN = join(TOOLING, 'heavy-run.mjs');
  const runCli = (args, env) =>
    spawnSync(process.execPath, [RUN, ...args], { encoding: 'utf8', env: { ...env, XOMONI_HEAVY_LOCK_DIR: dir } });

  it('runs the command holding the lock, passes its exit code, and gives the lock back', () => {
    const script = `const fs = require('node:fs'); const l = JSON.parse(fs.readFileSync(${JSON.stringify(join(dir, 'lock'))}, 'utf8')); process.stdout.write(l.label + ' ' + (process.env.${HELD_ENV} === l.token)); process.exit(3);`;
    const result = runCli([process.execPath, '-e', script], LOCAL);
    assert.equal(result.status, 3, result.stderr);
    assert.match(result.stdout, / -e .* true$/, 'the command saw the lock and its token');
    assert.equal(holder(dir), null);
  });

  it('runs the command at once in CI, with no lock', () => {
    const result = runCli([process.execPath, '-e', 'process.exit(0)'], { ...LOCAL, CI: 'true' });
    assert.equal(result.status, 0);
    assert.equal(existsSync(join(dir, 'queue')), false);
  });

  it('fails clearly without a command, or with one that does not exist', () => {
    assert.equal(runCli([], LOCAL).status, 2);
    const missing = runCli(['xomoni-no-such-command'], LOCAL);
    assert.equal(missing.status, 127);
    assert.match(missing.stderr, /can't run xomoni-no-such-command/);
    assert.equal(holder(dir), null);
  });

  it('gives the lock back when a process holding it until its end exits', () => {
    const script = `import { holdUntilExit } from ${JSON.stringify(LIB)}; holdUntilExit('verify', { dir: ${JSON.stringify(dir)} }); console.log(process.env.${HELD_ENV} ? 'held' : 'not held');`;
    const result = spawnSync(process.execPath, ['--input-type=module', '-e', script], { encoding: 'utf8', env: LOCAL });
    assert.equal(result.stdout.trim(), 'held', result.stderr);
    assert.equal(holder(dir), null);
    assert.equal(readFileSync(LIB, 'utf8').includes("process.once('exit'"), true);
  });
});
