import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { RateLimiter } from '../application/ports';
import { slidingWindowLimiter } from '../application/rate-limit';
import { BRAND_EXPORT_LIMIT, EXPORT_MESSAGES } from '../domain/my-data';

const currentViewer = vi.fn<() => Promise<{ id: string } | null>>();
const rpc = vi.fn();
const maybeSingle = vi.fn();
const query = { select: () => query, eq: vi.fn(() => query), maybeSingle };
vi.mock('@/modules/auth/server/session', () => ({ currentViewer: () => currentViewer() }));
vi.mock('@/shared/supabase/server', () => ({
  createServerSupabase: async () => ({ rpc: (name: string) => rpc(name) as unknown, from: () => query }),
}));

const { handleBrandExport, hasBrandData } = await import('./brand-data');

const SITE = 'https://xomoni.test';
const ADA = '00000000-0000-4000-a000-0000000000a1';
const BO = '00000000-0000-4000-a000-0000000000b0';
const EXPORT = { format: 'xomoni-brand-export', version: 1, profile: { goal: 'ada-goal' }, tests: [] };

/** A download from the account page: same origin, as the browser marks a fetch. */
const download = (query = '', headers: Record<string, string> = { 'sec-fetch-site': 'same-origin' }) =>
  new NextRequest(`${SITE}/api/brand/export${query}`, { headers });

/** Test dependencies: Ada signed in, the store answering `EXPORT`, no limit, a fixed clock. */
function deps(overrides: Partial<Parameters<typeof handleBrandExport>[1]> = {}) {
  const exportMyData = vi.fn(async (): Promise<unknown> => EXPORT);
  return {
    exportMyData,
    deps: {
      viewer: async () => ({ id: ADA }),
      store: async () => ({ exportMyData }),
      allow: (() => ({ ok: true })) as RateLimiter,
      now: () => new Date('2026-12-01T08:00:00Z'),
      ...overrides,
    },
  };
}

describe('GET /api/brand/export (#547)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('downloads the signed-in person’s brand data as a dated JSON attachment no cache keeps', async () => {
    const { deps: d } = deps();
    const response = await handleBrandExport(download(), d);
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('application/json; charset=utf-8');
    expect(response.headers.get('content-disposition')).toBe(
      'attachment; filename="xomoni-brand-data-2026-12-01.json"',
    );
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(JSON.parse(await response.text())).toEqual(EXPORT);
  });

  it('takes a request from the site’s own page by its Origin too', async () => {
    const { deps: d } = deps();
    expect((await handleBrandExport(download('', { origin: SITE }), d)).status).toBe(200);
  });

  it('answers a signed-out visitor 401 with a message, never data, and asks no database', async () => {
    const { deps: d, exportMyData } = deps({ viewer: async () => null });
    const response = await handleBrandExport(download(), d);
    expect(response.status).toBe(401);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(response.headers.get('content-disposition')).toBeNull();
    expect(await response.json()).toEqual({ error: EXPORT_MESSAGES.signed_out });
    expect(exportMyData).not.toHaveBeenCalled();
  });

  it.each([
    ['another site', { origin: 'https://evil.example' }],
    ['another site, by Sec-Fetch-Site', { 'sec-fetch-site': 'cross-site' }],
    ['a link opened from elsewhere', { 'sec-fetch-site': 'none' }],
    ['no browser marks at all', {}],
  ])('refuses %s with 403 before anything is read', async (_case, headers) => {
    const viewer = vi.fn(async () => ({ id: ADA }));
    const { deps: d, exportMyData } = deps({ viewer });
    const response = await handleBrandExport(download('', headers), d);
    expect(response.status).toBe(403);
    expect(viewer).not.toHaveBeenCalled();
    expect(exportMyData).not.toHaveBeenCalled();
  });

  it('can’t be pointed at another person: the address and headers name no one', async () => {
    const { deps: d, exportMyData } = deps();
    const allow = vi.fn<RateLimiter>(() => ({ ok: true }));
    const response = await handleBrandExport(
      download(`?user_id=${BO}&user=${BO}&id=${BO}`, { 'sec-fetch-site': 'same-origin', 'x-user-id': BO }),
      { ...d, allow },
    );
    expect(response.status).toBe(200);
    expect(allow).toHaveBeenCalledWith(ADA);
    expect(exportMyData).toHaveBeenCalledWith();
    expect(await response.text()).not.toContain(BO);
  });

  it('answers 429 past the limit, with Retry-After in whole seconds, and reads nothing', async () => {
    const { deps: d, exportMyData } = deps({ allow: () => ({ ok: false, retryAfterMs: 61_500 }) });
    const response = await handleBrandExport(download(), d);
    expect(response.status).toBe(429);
    expect(response.headers.get('retry-after')).toBe('62');
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(await response.json()).toEqual({ error: EXPORT_MESSAGES.too_many });
    expect(exportMyData).not.toHaveBeenCalled();
  });

  it('lets 5 downloads through in 10 minutes, then refuses the sixth', async () => {
    let now = 0;
    const { deps: d } = deps({
      allow: slidingWindowLimiter({
        limit: BRAND_EXPORT_LIMIT.max,
        windowMs: BRAND_EXPORT_LIMIT.minutes * 60_000,
        now: () => now,
      }),
    });
    for (let i = 0; i < 5; i++) {
      expect((await handleBrandExport(download(), d)).status).toBe(200);
      now += 1000;
    }
    const refused = await handleBrandExport(download(), d);
    expect(refused.status).toBe(429);
    expect(refused.headers.get('retry-after')).toBe('595');
  });

  it('answers 503 when the database failed or answered something else', async () => {
    for (const answer of [null, { format: 'other', version: 1 }]) {
      const { deps: d } = deps({ store: async () => ({ exportMyData: async () => answer }) });
      const response = await handleBrandExport(download(), d);
      expect(response.status).toBe(503);
      expect(response.headers.get('cache-control')).toBe('no-store');
      expect(await response.json()).toEqual({ error: EXPORT_MESSAGES.unavailable });
    }
  });

  it('reads the session and the database by default, with the person’s own session', async () => {
    currentViewer.mockResolvedValue({ id: ADA });
    rpc.mockResolvedValue({ data: EXPORT, error: null });
    const response = await handleBrandExport(download());
    expect(response.status).toBe(200);
    expect(rpc).toHaveBeenCalledWith('brand_export_my_data');
    currentViewer.mockResolvedValue(null);
    expect((await handleBrandExport(download())).status).toBe(401);
  });
});

describe('hasBrandData (#547)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('is false for a visitor, without asking the database', async () => {
    currentViewer.mockResolvedValue(null);
    await expect(hasBrandData()).resolves.toBe(false);
    expect(maybeSingle).not.toHaveBeenCalled();
  });

  it('is whether the signed-in person has a brand profile', async () => {
    currentViewer.mockResolvedValue({ id: ADA });
    maybeSingle.mockResolvedValue({ data: { user_id: ADA }, error: null });
    await expect(hasBrandData()).resolves.toBe(true);
    expect(query.eq).toHaveBeenCalledWith('user_id', ADA);
    maybeSingle.mockResolvedValue({ data: null, error: null });
    await expect(hasBrandData()).resolves.toBe(false);
  });

  it('is false when the profile couldn’t be read', async () => {
    currentViewer.mockResolvedValue({ id: ADA });
    maybeSingle.mockResolvedValue({ data: null, error: { message: 'down' } });
    await expect(hasBrandData()).resolves.toBe(false);
  });
});
