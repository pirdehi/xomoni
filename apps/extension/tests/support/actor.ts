import { vi } from 'vitest';
import { runCommand } from '../../src/content/actor';
import type { ActorCommand } from '../../src/shared/messages';

/** How far the fake clock moves at a time: short enough that what the page and the actor do keeps its order. */
const STEP_MS = 10;

/** No command waits longer than this for X's page: past it, a command still waiting is stuck, not slow. */
const LIMIT_MS = 60_000;

/** Which clocks `fakeActorClock` fakes: the timers only, so `Date` still reads the time a post's id carries. */
const TIMERS = ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] as const;

/**
 * Puts the timers on vitest's fake clock for a test of the content script's actor (`runActorCommand`). Call it in
 * `beforeEach`, with `vi.useRealTimers()` in `afterEach`.
 */
export function fakeActorClock(): void {
  vi.useFakeTimers({ toFake: [...TIMERS] });
}

/**
 * Runs one of the actor's commands on the fake clock (`fakeActorClock`), moving the clock on until the command
 * settles. The actor waits for X's page in real time (`sleep`, and `waitFor`'s poll and time limit), so on the real
 * clock a busy machine could run a test out of time, and a page that changes after a delay (a menu X builds again
 * 20 ms after opening it) could change before or after the actor looks. On the fake clock those waits take no time,
 * and the page and the actor act in the same order every run.
 */
export async function runActorCommand(command: ActorCommand): Promise<unknown> {
  const state = { settled: false };
  const running = runCommand(command);
  const done = running.then(
    () => (state.settled = true),
    () => (state.settled = true),
  );
  for (let waited = 0; !state.settled; waited += STEP_MS) {
    if (waited > LIMIT_MS) throw new Error(`${command.cmd} still waited after ${LIMIT_MS} ms on the fake clock`);
    await vi.advanceTimersByTimeAsync(STEP_MS);
  }
  await done;
  return running;
}
