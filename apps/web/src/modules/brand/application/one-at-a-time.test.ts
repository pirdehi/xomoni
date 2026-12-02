import { describe, expect, it } from 'vitest';
import { oneAtATime } from './one-at-a-time';

describe('one piece of work per key at a time (#542)', () => {
  it('says busy while the same key’s work runs, and runs another key’s', async () => {
    const once = oneAtATime();
    let release: ((value: string) => void) | undefined;
    const slow = once('ada:interview', () => new Promise<string>((resolve) => (release = resolve)));
    expect(await once('ada:interview', () => Promise.resolve('again'))).toEqual({ busy: true });
    expect(await once('bo:interview', () => Promise.resolve('hers'))).toEqual({ busy: false, value: 'hers' });
    release?.('done');
    expect(await slow).toEqual({ busy: false, value: 'done' });
    expect(await once('ada:interview', () => Promise.resolve('next'))).toEqual({ busy: false, value: 'next' });
  });

  it('frees the key when the work fails', async () => {
    const once = oneAtATime();
    await expect(once('k', () => Promise.reject(new Error('down')))).rejects.toThrow('down');
    expect(await once('k', () => Promise.resolve(1))).toEqual({ busy: false, value: 1 });
  });
});
