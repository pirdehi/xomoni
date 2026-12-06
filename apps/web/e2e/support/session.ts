import type { BrowserContext, Cookie } from '@playwright/test';

/** The longest piece of a session cookie @supabase/ssr writes; a longer value is split into `.0`, `.1`… chunks. */
const CHUNK = 3180;

/**
 * The Supabase session cookie a browser holds (`sb-<ref>-auth-token`, `base64-` + base64url JSON, possibly split into
 * `.0`, `.1`… chunks): its pieces in order, and the session they spell.
 */
async function sessionCookie(context: BrowserContext): Promise<{ pieces: Cookie[]; session: Record<string, unknown> }> {
  const pieces = (await context.cookies())
    .filter((c) => /^sb-.+-auth-token(\.\d+)?$/.test(c.name))
    .sort((a, b) => Number(a.name.split('.')[1] ?? 0) - Number(b.name.split('.')[1] ?? 0));
  const value = pieces.map((c) => c.value).join('');
  if (!value.startsWith('base64-')) throw new Error('no Supabase session cookie in this browser');
  const session = JSON.parse(Buffer.from(value.slice('base64-'.length), 'base64url').toString('utf8')) as Record<
    string,
    unknown
  >;
  return { pieces, session };
}

/** The refresh token of the session a browser holds, read from the Supabase session cookie. */
export async function refreshTokenOf(context: BrowserContext): Promise<string> {
  return String((await sessionCookie(context)).session.refresh_token);
}

/**
 * Rewrites the session a browser holds, as anyone with the browser could edit its cookie (#610): `change` is given the
 * session's JSON and returns the new one, which is written back as @supabase/ssr writes it, in pieces of the same
 * name and attributes.
 */
export async function rewriteSession(
  context: BrowserContext,
  change: (session: Record<string, unknown>) => Record<string, unknown>,
): Promise<void> {
  const { pieces, session } = await sessionCookie(context);
  const [first] = pieces;
  if (!first) throw new Error('no Supabase session cookie in this browser');
  const key = first.name.replace(/\.\d+$/, '');
  const value = `base64-${Buffer.from(JSON.stringify(change(session))).toString('base64url')}`;
  const named =
    value.length <= CHUNK
      ? [{ name: key, value }]
      : Array.from({ length: Math.ceil(value.length / CHUNK) }, (_, i) => ({
          name: `${key}.${i}`,
          value: value.slice(i * CHUNK, (i + 1) * CHUNK),
        }));
  for (const piece of pieces) await context.clearCookies({ name: piece.name });
  const { domain, path, expires, httpOnly, secure, sameSite } = first;
  await context.addCookies(named.map((piece) => ({ ...piece, domain, path, expires, httpOnly, secure, sameSite })));
}

/** Whether Supabase Auth still renews a session from this refresh token. */
export async function canRenew(refreshToken: string): Promise<boolean> {
  const api = process.env.SUPABASE_URL ?? 'http://127.0.0.1:54321';
  const response = await fetch(`${api}/auth/v1/token?grant_type=refresh_token`, {
    method: 'POST',
    headers: { apikey: process.env.SUPABASE_PUBLISHABLE_KEY ?? '', 'Content-Type': 'application/json' },
    body: JSON.stringify({ refresh_token: refreshToken }),
  });
  return response.ok;
}
