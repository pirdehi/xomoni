import { describe, expect, it, vi } from 'vitest';
import { redirectOf } from '@test/server-helpers';
import { NavigationThrow } from '@test/fakes/navigation';
import { currentViewer } from '@/modules/auth/server/session';
import { createServerSupabase } from '@/shared/supabase/server';
import type { ProductDocumentStore } from '../application/ports';
import { LINK_SCRIPT, MANAGE_LINK, type ProductDocument } from '../domain/document';
import { handleProductDocument, loadManageView, requestLanguage, versionParam, type ProductDocsDeps } from './document';

vi.mock('@/shared/supabase/server', () => ({ createServerSupabase: vi.fn() }));
vi.mock('@/modules/auth/server/session', () => ({ requireViewer: vi.fn(), currentViewer: vi.fn() }));

const persianPage =
  '<!doctype html><html lang="fa"><body><h1>موتور برند</h1><a href="?lang=en">English</a></body></html>';
const englishPage =
  '<!doctype html><html lang="en"><body><h1>Brand engine</h1><a href="?lang=fa">فارسی</a></body></html>';
const draftPage = '<!doctype html><html lang="fa"><body><h1>Draft</h1></body></html>';

const version = (over: Partial<ProductDocument>): ProductDocument => ({
  id: 2,
  slug: 'product',
  title: 'Persian',
  createdAt: '2026-11-28T10:00:00Z',
  html: persianPage,
  ...over,
});

/** The published versions, as anyone reads them, and the newest stored ones, which only a super-admin reads. */
const PUBLISHED: Record<string, ProductDocument> = {
  product: version({}),
  'product-en': version({ id: 3, slug: 'product-en', title: 'English', html: englishPage }),
};
const LATEST: Record<string, ProductDocument> = { ...PUBLISHED, product: version({ id: 4, html: draftPage }) };

function store(admin: boolean, over: Partial<ProductDocumentStore> = {}): ProductDocumentStore {
  return {
    isSuperadmin: vi.fn(() => Promise.resolve(admin)),
    published: vi.fn((slug: string) => Promise.resolve(PUBLISHED[slug] ?? null)),
    latest: vi.fn((slug: string) => Promise.resolve(LATEST[slug] ?? null)),
    byId: vi.fn((slugs: readonly string[], id: number) =>
      Promise.resolve(
        id === 1 && slugs.includes('product')
          ? version({ id: 1, title: 'Old', createdAt: '2026-11-27T10:00:00Z', html: '<body>old</body>' })
          : null,
      ),
    ),
    versions: vi.fn((slug: string) =>
      Promise.resolve(
        slug === 'product'
          ? [{ id: 2, slug, title: 'New', createdAt: '2026-11-28T10:00:00Z' }]
          : [{ id: 3, slug, title: 'English', createdAt: '2026-11-28T11:00:00Z' }],
      ),
    ),
    add: () => Promise.reject(new Error('not used')),
    ...over,
  };
}

type Who = 'signed-out' | 'stranger' | 'superadmin';

function deps(
  who: Who,
  over: Partial<ProductDocumentStore> = {},
): ProductDocsDeps & { signedIn: ReturnType<typeof vi.fn>; viewer: ReturnType<typeof vi.fn>; s: ProductDocumentStore } {
  const s = store(who === 'superadmin', over);
  const signedIn = vi.fn((returnTo: string) =>
    who === 'signed-out'
      ? Promise.reject(new NavigationThrow(`/product/login?next=${encodeURIComponent(returnTo)}`))
      : Promise.resolve({ id: 'u1' }),
  );
  const viewer = vi.fn(() => Promise.resolve(who === 'signed-out' ? null : { id: 'u1' }));
  return { signedIn, viewer, store: () => Promise.resolve(s), s };
}

const get = (query = '', acceptLanguage?: string) =>
  new Request(
    `https://xomoni.com/product/document${query}`,
    acceptLanguage === undefined ? undefined : { headers: { 'Accept-Language': acceptLanguage } },
  );

function expectDocumentHeaders(response: Response) {
  expect(response.headers.get('Content-Type')).toBe('text/html; charset=utf-8');
  expect(response.headers.get('Cache-Control')).toBe('private, no-store');
  expect(response.headers.get('X-Robots-Tag')).toBe('noindex, nofollow');
  expect(response.headers.get('Vary')).toBe('Accept-Language');
}

describe('versionParam', () => {
  it('reads a positive whole number, nothing, or anything else as invalid', () => {
    expect(versionParam('https://xomoni.com/product/document')).toBeNull();
    expect(versionParam('https://xomoni.com/product/document?v=12')).toBe(12);
    for (const bad of ['0', '-1', '1.5', 'abc', '', '01', '1e3', '9'.repeat(16)]) {
      expect(versionParam(`https://xomoni.com/product/document?v=${bad}`)).toBe('invalid');
    }
  });
});

describe('requestLanguage', () => {
  it('follows ?lang= first, then the browser, and English without either', () => {
    expect(requestLanguage(get('?lang=fa', 'en-US'))).toBe('fa');
    expect(requestLanguage(get('?lang=en', 'fa-IR'))).toBe('en');
    expect(requestLanguage(get('', 'fa-IR,fa;q=0.9'))).toBe('fa');
    expect(requestLanguage(get('?lang=de', 'fa'))).toBe('fa');
    expect(requestLanguage(get('?lang=FA'))).toBe('en');
    expect(requestLanguage(get())).toBe('en');
  });
});

describe('handleProductDocument: anyone (ADR-0049)', () => {
  it.each<[Who]>([['signed-out'], ['stranger']])(
    'serves %s the published document, never sending them to sign in, without the versions link',
    async (who) => {
      const d = deps(who);
      const response = await handleProductDocument(get('?lang=en'), d);
      expect(response.status).toBe(200);
      expectDocumentHeaders(response);
      expect(response.headers.get('Content-Language')).toBe('en');
      const body = await response.text();
      expect(body).toContain('<h1>Brand engine</h1>');
      expect(body).toContain('<a href="?lang=fa">فارسی</a>');
      expect(body).toContain(LINK_SCRIPT);
      expect(body).not.toContain(MANAGE_LINK);
      expect(body).not.toContain('/product/documents');
      expect(d.signedIn).not.toHaveBeenCalled();
      expect(d.s.latest).not.toHaveBeenCalled();
    },
  );

  it('never asks the database whether a signed-out visitor is a super-admin', async () => {
    const d = deps('signed-out');
    await handleProductDocument(get(), d);
    expect(d.s.isSuperadmin).not.toHaveBeenCalled();
  });

  it('serves Persian for ?lang=fa, and by Accept-Language without lang', async () => {
    for (const request of [get('?lang=fa'), get('', 'fa-IR,fa;q=0.9,en;q=0.8'), get('?lang=nope', 'fa')]) {
      const response = await handleProductDocument(request, deps('signed-out'));
      expect(response.headers.get('Content-Language')).toBe('fa');
      expect(await response.text()).toContain('<h1>موتور برند</h1>');
    }
  });

  it('serves English by default and to a browser that doesn’t prefer Persian', async () => {
    for (const request of [get(), get('', 'en-US,en;q=0.9'), get('', 'de-DE'), get('?lang=', 'en,fa;q=0.5')]) {
      const response = await handleProductDocument(request, deps('signed-out'));
      expect(response.headers.get('Content-Language')).toBe('en');
    }
  });

  it('falls back to the other language when the one asked for has no published version', async () => {
    const d = deps('signed-out', {
      published: (slug) => Promise.resolve(slug === 'product' ? PUBLISHED.product! : null),
    });
    const response = await handleProductDocument(get('?lang=en'), d);
    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Language')).toBe('fa');
    expect(await response.text()).toContain('موتور برند');
  });

  it('answers a plain 404 when nothing is published, saying nothing about drafts', async () => {
    const response = await handleProductDocument(
      get('?lang=fa'),
      deps('stranger', { published: () => Promise.resolve(null) }),
    );
    expect(response.status).toBe(404);
    expectDocumentHeaders(response);
    const body = await response.text();
    expect(body).toContain('This page could not be found.');
    expect(body).not.toContain('version');
    expect(body).not.toContain('Upload');
  });

  it('lets a failing store fail the request rather than answer with something else', async () => {
    const d = deps('signed-out', { published: () => Promise.reject(new Error('public_product_document: down')) });
    await expect(handleProductDocument(get(), d)).rejects.toThrow('down');
  });
});

describe('handleProductDocument: a super-admin', () => {
  it('serves the newest stored version, private, unindexed, with the versions link and link script', async () => {
    const d = deps('superadmin');
    const response = await handleProductDocument(get('?lang=fa'), d);
    expect(response.status).toBe(200);
    expectDocumentHeaders(response);
    const body = await response.text();
    expect(body).toContain('<h1>Draft</h1>');
    expect(body).toContain(MANAGE_LINK);
    expect(body).toContain(LINK_SCRIPT);
    expect(d.s.published).not.toHaveBeenCalled();
    expect(d.signedIn).not.toHaveBeenCalled();
  });

  it('serves the version ?v= names, with the versions link, and returns to it after signing in', async () => {
    const d = deps('superadmin');
    const response = await handleProductDocument(get('?v=1'), d);
    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Language')).toBe('fa');
    const body = await response.text();
    expect(body).toContain('old');
    expect(body).toContain(MANAGE_LINK);
    expect(d.signedIn).toHaveBeenCalledWith('/product/document?v=1');
    expect(d.s.byId).toHaveBeenCalledWith(['product', 'product-en'], 1);
  });

  it('is told when there is no document yet, or no such version', async () => {
    const nothing = { latest: () => Promise.resolve(null) };
    const empty = await handleProductDocument(get(), deps('superadmin', nothing));
    expect(empty.status).toBe(200);
    expect(await empty.text()).toContain('Upload the first version');
    const unknown = await handleProductDocument(get('?v=9'), deps('superadmin'));
    expect(unknown.status).toBe(404);
    expect(await unknown.text()).toContain('No version with that number.');
    const invalid = await handleProductDocument(get('?v=abc'), deps('superadmin'));
    expect(invalid.status).toBe(404);
    expect(await invalid.text()).toContain('No version with that number.');
  });
});

describe('handleProductDocument: ?v= stays a super-admin’s (ADR-0048)', () => {
  it('answers anyone signed in who isn’t a super-admin with a plain 404, whatever exists', async () => {
    for (const query of ['?v=1', '?v=abc', '?v=', '?v=1&lang=en']) {
      const d = deps('stranger');
      const response = await handleProductDocument(get(query), d);
      expect(response.status).toBe(404);
      const body = await response.text();
      expect(body).toContain('This page could not be found.');
      expect(body).not.toContain('Brand engine');
      expect(body).not.toContain('version');
      expect(d.s.byId).not.toHaveBeenCalled();
    }
  });

  it('sends a signed-out visitor to sign in and back before touching the store', async () => {
    const storeFn = vi.fn();
    const d = deps('signed-out');
    expect(await redirectOf(handleProductDocument(get('?v=2'), { ...d, store: storeFn }))).toBe(
      '/product/login?next=%2Fproduct%2Fdocument%3Fv%3D2',
    );
    expect(await redirectOf(handleProductDocument(get('?v=abc'), { ...d, store: storeFn }))).toBe(
      '/product/login?next=%2Fproduct%2Fdocument',
    );
    expect(storeFn).not.toHaveBeenCalled();
  });
});

describe('handleProductDocument: defaults', () => {
  it('builds its store on the request-bound Supabase client and reads the viewer from the session', async () => {
    vi.mocked(currentViewer).mockResolvedValue(null);
    const maybeSingle = vi.fn(() => Promise.resolve({ data: null, error: null }));
    const rpc = vi.fn(() => ({ maybeSingle }));
    vi.mocked(createServerSupabase).mockResolvedValue({ rpc } as never);
    const response = await handleProductDocument(get());
    expect(response.status).toBe(404);
    expect(rpc).toHaveBeenCalledWith('public_product_document', { p_slug: 'product-en' });
    expect(rpc).toHaveBeenCalledWith('public_product_document', { p_slug: 'product' });
    expect(rpc).not.toHaveBeenCalledWith('is_superadmin');
  });
});

describe('loadManageView', () => {
  it('gives a super-admin both languages’ versions', async () => {
    const d = deps('superadmin');
    expect(await loadManageView(d)).toEqual({
      versions: {
        fa: [{ id: 2, slug: 'product', title: 'New', createdAt: '2026-11-28T10:00:00Z' }],
        en: [{ id: 3, slug: 'product-en', title: 'English', createdAt: '2026-11-28T11:00:00Z' }],
      },
    });
    expect(d.signedIn).toHaveBeenCalledWith('/product/documents');
  });

  it('gives anyone else the site’s 404', async () => {
    await expect(loadManageView(deps('stranger'))).rejects.toBeInstanceOf(NavigationThrow);
  });

  it('sends a signed-out visitor to sign in', async () => {
    expect(await redirectOf(loadManageView(deps('signed-out')))).toBe('/product/login?next=%2Fproduct%2Fdocuments');
  });
});
