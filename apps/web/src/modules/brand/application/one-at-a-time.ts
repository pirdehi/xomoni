// One piece of work per key at a time (#542), in this server process: a person's interview writes and each of their
// analyses, so a double click, a reload or a second tab doesn't make the same AI call twice or put two answers in one
// place. A key is held while its work runs and freed when it ends, however it ends. Per instance, like the rate limiter:
// the database's rules stand behind it.
import type { OneAtATime } from './ports';

/** A {@link OneAtATime} with its own keys: `busy` while the same key's work runs, else the work's value. */
export function oneAtATime(): OneAtATime {
  const running = new Set<string>();
  return async (key, work) => {
    if (running.has(key)) return { busy: true };
    running.add(key);
    try {
      return { busy: false, value: await work() };
    } finally {
      running.delete(key);
    }
  };
}
