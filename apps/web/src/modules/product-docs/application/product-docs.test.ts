import { describe, expect, it, vi } from 'vitest';
import type { ProductDocument } from '../domain/document';
import type { ProductDocumentStore } from './ports';
import { addVersion, listVersions, openProductDocument, openVersion, VERSION_LIST_LIMIT } from './product-docs';

const doc = (over: Partial<ProductDocument> = {}): ProductDocument => ({
  id: 7,
  slug: 'product',
  title: 'Brand engine',
  createdAt: '2026-11-28T10:00:00Z',
  html: '<html><body>hi</body></html>',
  ...over,
});

const persian = doc();
const english = doc({ id: 9, slug: 'product-en', title: 'Brand engine (English)' });
const persianDraft = doc({ id: 10, title: 'Unpublished draft' });

/**
 * A fake store: `admin` says whether the signed-in person is a super-admin; `latest` holds every newest stored version,
 * `published` the newest published ones, which a super-admin's draft may be ahead of.
 */
function store(admin: boolean | 'error', over: Partial<ProductDocumentStore> = {}): ProductDocumentStore {
  const latest: Record<string, ProductDocument> = { product: persianDraft, 'product-en': english };
  const published: Record<string, ProductDocument> = { product: persian, 'product-en': english };
  return {
    isSuperadmin: vi.fn(() => (admin === 'error' ? Promise.reject(new Error('JWT expired')) : Promise.resolve(admin))),
    published: vi.fn((slug: string) => Promise.resolve(published[slug] ?? null)),
    latest: vi.fn((slug: string) => Promise.resolve(latest[slug] ?? null)),
    byId: vi.fn((slugs: readonly string[], id: number) => {
      const found = [doc({ id: 3, title: 'Older' }), english].find((d) => d.id === id && slugs.includes(d.slug));
      return Promise.resolve(found ?? null);
    }),
    versions: vi.fn((slug: string) => Promise.resolve(slug === 'product' ? [persianDraft, persian] : [english])),
    add: vi.fn((input: { slug: string; title: string; html: string }) =>
      Promise.resolve({ id: 8, slug: input.slug, title: input.title, createdAt: '2026-11-28T11:00:00Z' }),
    ),
    ...over,
  };
}

describe('openProductDocument (ADR-0049)', () => {
  it('gives a signed-out visitor the newest published version in the language asked, without asking who they are', async () => {
    const s = store(false);
    expect(await openProductDocument(s, 'fa', false)).toEqual({
      status: 'ok',
      superadmin: false,
      language: 'fa',
      document: persian,
    });
    expect(await openProductDocument(s, 'en', false)).toMatchObject({ language: 'en', document: english });
    expect(s.published).toHaveBeenCalledWith('product');
    expect(s.published).toHaveBeenCalledWith('product-en');
    expect(s.isSuperadmin).not.toHaveBeenCalled();
    expect(s.latest).not.toHaveBeenCalled();
  });

  it('gives someone signed in who isn’t a super-admin the same published version', async () => {
    const s = store(false);
    expect(await openProductDocument(s, 'fa', true)).toMatchObject({ superadmin: false, document: persian });
    expect(s.isSuperadmin).toHaveBeenCalledOnce();
    expect(s.latest).not.toHaveBeenCalled();
  });

  it('gives a super-admin the newest stored version, ahead of the published one', async () => {
    const s = store(true);
    expect(await openProductDocument(s, 'fa', true)).toEqual({
      status: 'ok',
      superadmin: true,
      language: 'fa',
      document: persianDraft,
    });
    expect(s.latest).toHaveBeenCalledWith('product');
    expect(s.published).not.toHaveBeenCalled();
  });

  it('falls back to the other language when the one asked for has nothing to show', async () => {
    const noEnglish = store(false, {
      published: (slug) => Promise.resolve(slug === 'product' ? persian : null),
    });
    expect(await openProductDocument(noEnglish, 'en', false)).toMatchObject({ language: 'fa', document: persian });
    const noPersian = store(true, {
      latest: (slug) => Promise.resolve(slug === 'product-en' ? english : null),
    });
    expect(await openProductDocument(noPersian, 'fa', true)).toMatchObject({ language: 'en', superadmin: true });
  });

  it('says missing when neither language has anything to show, and whose page it would have been', async () => {
    const nothing = { published: () => Promise.resolve(null), latest: () => Promise.resolve(null) };
    expect(await openProductDocument(store(false, nothing), 'fa', false)).toEqual({
      status: 'missing',
      superadmin: false,
    });
    expect(await openProductDocument(store(true, nothing), 'en', true)).toEqual({
      status: 'missing',
      superadmin: true,
    });
  });

  it('treats a failed super-admin check as a public visitor: never the drafts, never an error', async () => {
    const s = store('error');
    expect(await openProductDocument(s, 'fa', true)).toMatchObject({ superadmin: false, document: persian });
    expect(s.latest).not.toHaveBeenCalled();
  });

  it('lets a failing store fail the request', async () => {
    const s = store(false, { published: () => Promise.reject(new Error('public_product_document: down')) });
    await expect(openProductDocument(s, 'fa', false)).rejects.toThrow('down');
  });
});

describe('openVersion', () => {
  it('gives a super-admin the version they name, in either language', async () => {
    const s = store(true);
    expect(await openVersion(s, 3)).toMatchObject({ status: 'ok', language: 'fa', document: { id: 3 } });
    expect(await openVersion(s, 9)).toMatchObject({ status: 'ok', language: 'en', document: { id: 9 } });
    expect(s.byId).toHaveBeenCalledWith(['product', 'product-en'], 3);
  });

  it('says missing when there is no such version', async () => {
    expect(await openVersion(store(true), 99)).toEqual({ status: 'missing' });
  });

  it('says missing for a version of a document that is neither language', async () => {
    const s = store(true, { byId: () => Promise.resolve(doc({ id: 4, slug: 'product-draft' })) });
    expect(await openVersion(s, 4)).toEqual({ status: 'missing' });
  });

  it('tells anyone else only that it is forbidden, without reading any version', async () => {
    const s = store(false);
    expect(await openVersion(s, 3)).toEqual({ status: 'forbidden' });
    expect(s.byId).not.toHaveBeenCalled();
  });
});

describe('listVersions', () => {
  it('lists each language’s versions up to the limit for a super-admin', async () => {
    const s = store(true);
    expect(await listVersions(s)).toEqual({ status: 'ok', versions: { fa: [persianDraft, persian], en: [english] } });
    expect(s.versions).toHaveBeenCalledWith('product', VERSION_LIST_LIMIT);
    expect(s.versions).toHaveBeenCalledWith('product-en', VERSION_LIST_LIMIT);
  });

  it('lists nothing for anyone else', async () => {
    const s = store(false);
    expect(await listVersions(s)).toEqual({ status: 'forbidden' });
    expect(s.versions).not.toHaveBeenCalled();
  });
});

describe('addVersion', () => {
  const page = '<!doctype html><html><body>new</body></html>';

  it('stores a checked Persian version under `product`, with its title trimmed', async () => {
    const s = store(true);
    const result = await addVersion(s, { language: 'fa', title: '  Version two ', html: page });
    expect(result).toEqual({
      ok: true,
      language: 'fa',
      version: { id: 8, slug: 'product', title: 'Version two', createdAt: '2026-11-28T11:00:00Z' },
    });
    expect(s.add).toHaveBeenCalledWith({ slug: 'product', title: 'Version two', html: page });
  });

  it('stores an English version under `product-en`', async () => {
    const s = store(true);
    expect(await addVersion(s, { language: 'en', title: 'English', html: page })).toMatchObject({
      ok: true,
      language: 'en',
    });
    expect(s.add).toHaveBeenCalledWith({ slug: 'product-en', title: 'English', html: page });
  });

  it('refuses any other language before asking the store anything, so no other slug can be written', async () => {
    const s = store(true);
    for (const language of ['', 'de', 'FA', 'product', 'product-draft', 'en ', 'fa;en']) {
      expect(await addVersion(s, { language, title: 'x', html: page })).toEqual({ ok: false, problem: 'bad-language' });
    }
    expect(s.isSuperadmin).not.toHaveBeenCalled();
    expect(s.add).not.toHaveBeenCalled();
  });

  it('refuses a bad document before asking the store anything', async () => {
    const s = store(true);
    expect(await addVersion(s, { language: 'fa', title: 'x', html: 'plain text' })).toEqual({
      ok: false,
      problem: 'not-html',
    });
    expect(await addVersion(s, { language: 'en', title: ' ', html: page })).toEqual({
      ok: false,
      problem: 'bad-title',
    });
    expect(s.isSuperadmin).not.toHaveBeenCalled();
    expect(s.add).not.toHaveBeenCalled();
  });

  it('refuses anyone who is not a super-admin without writing', async () => {
    const s = store(false);
    expect(await addVersion(s, { language: 'fa', title: 'x', html: page })).toEqual({
      ok: false,
      problem: 'forbidden',
    });
    expect(s.add).not.toHaveBeenCalled();
  });

  it('reports a failed write, and a failed check, as failed', async () => {
    expect(
      await addVersion(store(true, { add: () => Promise.reject(new Error('42501')) }), {
        language: 'fa',
        title: 'x',
        html: page,
      }),
    ).toEqual({ ok: false, problem: 'failed' });
    expect(await addVersion(store('error'), { language: 'en', title: 'x', html: page })).toEqual({
      ok: false,
      problem: 'failed',
    });
  });
});
