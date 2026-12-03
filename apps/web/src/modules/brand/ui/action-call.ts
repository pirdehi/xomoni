// Calling a brand Server Action from a page (#542): its answer, or a calm `failed` when the request itself didn't get
// through (offline, a server error), so the page offers *Try again* instead of an error page. A redirect or a
// not-found the action asked for is Next.js's own error, thrown on for its boundary to follow.
import { BRAND_PROBLEM_MESSAGES, type BrandProblem } from '../domain/problems';

/** Whether `error` is Next.js's way of navigating from a Server Action: a redirect, or the not-found page. */
export function isNavigationError(error: unknown): boolean {
  const digest = typeof error === 'object' && error !== null ? (error as { digest?: unknown }).digest : undefined;
  return (
    typeof digest === 'string' &&
    (digest.startsWith('NEXT_REDIRECT') || digest.startsWith('NEXT_HTTP_ERROR_FALLBACK') || digest === 'NEXT_NOT_FOUND')
  );
}

/** What a call that didn't get through answers. */
export const CALL_FAILED: { readonly error: string; readonly problem: BrandProblem } = {
  error: BRAND_PROBLEM_MESSAGES.failed,
  problem: 'failed',
};

/** Runs `action`: its answer, or {@link CALL_FAILED}; a navigation error is thrown on. */
export async function callAction<T>(action: () => Promise<T>): Promise<T | typeof CALL_FAILED> {
  try {
    return await action();
  } catch (error) {
    if (isNavigationError(error)) throw error;
    return CALL_FAILED;
  }
}
