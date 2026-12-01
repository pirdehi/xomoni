import 'server-only';
// The person's own brand data on the server (#547, ADR-0050): whether the account page shows its card, and the body of
// `GET /api/brand/export`, the download. Everything runs with the request's own session: the person is whoever the
// session cookie names (`currentViewer`, which also holds a session that owes a code from an authenticator app back,
// ADR-0036), and the database reads only their rows. The route takes nothing from the address or the body, so no
// request can name another person. It answers only the site's own pages, so another site can't start a download.
import type { NextRequest } from 'next/server';
import { currentViewer } from '@/modules/auth/server/session';
import { crossSiteRefused, isSameOriginRequest } from '@/shared/http/same-origin';
import { createServerSupabase } from '@/shared/supabase/server';
import { type BrandDataStore, exportBrandData, showsBrandDataCard } from '../application/my-data';
import type { RateLimiter } from '../application/ports';
import { slidingWindowLimiter } from '../application/rate-limit';
import { BRAND_EXPORT_LIMIT, EXPORT_MESSAGES } from '../domain/my-data';
import { supabaseBrandDataStore } from '../infrastructure/supabase-brand-data';

/** The brand data store for this request, with the request's session. */
export async function brandDataStore(): Promise<BrandDataStore> {
  return supabaseBrandDataStore(await createServerSupabase());
}

/**
 * Whether the signed-in person has brand data, so the account page shows *Your brand data*. False when signed out or
 * when it couldn't be read. Reads the request's cookies: call it inside `<Suspense>`.
 */
export async function hasBrandData(): Promise<boolean> {
  const viewer = await currentViewer();
  if (!viewer) return false;
  return showsBrandDataCard(await brandDataStore(), viewer.id);
}

/** What the download's handler needs, swapped in tests. */
export interface ExportDeps {
  /** The signed-in person's id, or null. */
  viewer: () => Promise<{ id: string } | null>;
  /** The store, with the request's session. */
  store: () => Promise<Pick<BrandDataStore, 'exportMyData'>>;
  /** The download's limit, per person. */
  allow: RateLimiter;
  /** The clock that dates the file's name. */
  now: () => Date;
}

/**
 * The download's limit per person, a sliding window in this server instance's memory (the answers route's limiter,
 * #541): enough to stop a stuck button or a script from reading every row again and again.
 */
const allowExport = slidingWindowLimiter({
  limit: BRAND_EXPORT_LIMIT.max,
  windowMs: BRAND_EXPORT_LIMIT.minutes * 60_000,
});

const DEFAULT_DEPS: ExportDeps = {
  viewer: currentViewer,
  store: brandDataStore,
  allow: allowExport,
  now: () => new Date(),
};

/** A JSON answer that no cache keeps. */
function answer(status: number, body: unknown, headers: Record<string, string> = {}): Response {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store', ...headers } });
}

/**
 * `GET /api/brand/export`: the signed-in person's brand data as `xomoni-brand-data-YYYY-MM-DD.json`, an attachment no
 * cache keeps. 403 from another site, 401 signed out, 429 past the limit (with `Retry-After`), 503 when the database
 * couldn't be read.
 */
export async function handleBrandExport(request: NextRequest, deps: ExportDeps = DEFAULT_DEPS): Promise<Response> {
  if (!isSameOriginRequest(request, request.nextUrl.origin)) return crossSiteRefused();
  const viewer = await deps.viewer();
  if (!viewer) return answer(401, { error: EXPORT_MESSAGES.signed_out });
  const outcome = await exportBrandData({ store: await deps.store(), allow: deps.allow, now: deps.now }, viewer.id);
  if (!outcome.ok) {
    if (outcome.problem === 'too_many')
      return answer(
        429,
        { error: EXPORT_MESSAGES.too_many },
        {
          'Retry-After': String(Math.max(1, Math.ceil(outcome.retryAfterMs / 1000))),
        },
      );
    return answer(503, { error: EXPORT_MESSAGES.unavailable });
  }
  return new Response(outcome.json, {
    status: 200,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Disposition': `attachment; filename="${outcome.fileName}"`,
      'Cache-Control': 'no-store',
    },
  });
}
