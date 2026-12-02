import { describe, expect, it } from 'vitest';
import { CALL_FAILED, callAction, isNavigationError } from './action-call';

/** An error as Next.js makes one to navigate. */
const navigation = (digest: string) => Object.assign(new Error(digest), { digest });

describe('calling a brand Server Action (#542)', () => {
  it('gives back its answer', async () => {
    expect(await callAction(() => Promise.resolve({ answered: 1 }))).toEqual({ answered: 1 });
  });

  it('turns a request that didn’t get through into a calm failure', async () => {
    expect(await callAction(() => Promise.reject(new TypeError('Failed to fetch')))).toBe(CALL_FAILED);
    expect(
      await callAction(() => Promise.reject(new Error('An unexpected response was received from the server.'))),
    ).toBe(CALL_FAILED);
    expect(CALL_FAILED.problem).toBe('failed');
  });

  it('throws a redirect or a not-found on, for Next.js to follow', async () => {
    const redirect = navigation('NEXT_REDIRECT;push;/brand/analyses;303;');
    await expect(callAction(() => Promise.reject(redirect))).rejects.toBe(redirect);
    const notFound = navigation('NEXT_HTTP_ERROR_FALLBACK;404');
    await expect(callAction(() => Promise.reject(notFound))).rejects.toBe(notFound);
  });

  it('knows Next.js’s navigation errors from any other', () => {
    expect(isNavigationError(navigation('NEXT_NOT_FOUND'))).toBe(true);
    for (const error of [new Error('x'), navigation('SOMETHING'), { digest: 5 }, null, 'NEXT_REDIRECT'])
      expect(isNavigationError(error)).toBe(false);
  });
});
