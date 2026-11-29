import { describe, expect, it, vi } from 'vitest';
import { createBrowserSupabase } from '@/shared/supabase/browser';
import { browserProductDocs } from './product-docs';

vi.mock('@/shared/supabase/browser', () => ({ createBrowserSupabase: vi.fn() }));

/** A browser client whose insert answers with a stored version of `slug`. */
function client(slug: string) {
  const single = vi.fn(() =>
    Promise.resolve({
      data: { id: 3, slug, title: 'Brand engine', created_at: '2026-11-28T10:00:00Z' },
      error: null,
    }),
  );
  const insert = vi.fn(() => ({ select: () => ({ single }) }));
  const rpc = vi.fn(() => Promise.resolve({ data: true, error: null }));
  vi.mocked(createBrowserSupabase).mockReturnValue({ rpc, from: () => ({ insert }) } as never);
  return { insert, rpc };
}

describe('browserProductDocs', () => {
  it('adds a Persian version straight to Supabase as the signed-in person', async () => {
    const { insert } = client('product');
    const result = await browserProductDocs.addVersion({
      language: 'fa',
      title: 'Brand engine',
      html: '<html><body>x</body></html>',
    });

    expect(result).toEqual({
      ok: true,
      language: 'fa',
      version: { id: 3, slug: 'product', title: 'Brand engine', createdAt: '2026-11-28T10:00:00Z' },
    });
    expect(insert).toHaveBeenCalledWith({
      slug: 'product',
      title: 'Brand engine',
      html: '<html><body>x</body></html>',
    });
  });

  it('adds an English version under its own slug', async () => {
    const { insert } = client('product-en');
    const result = await browserProductDocs.addVersion({
      language: 'en',
      title: 'Brand engine',
      html: '<body>x</body>',
    });
    expect(result).toMatchObject({ ok: true, language: 'en', version: { slug: 'product-en' } });
    expect(insert).toHaveBeenCalledWith({ slug: 'product-en', title: 'Brand engine', html: '<body>x</body>' });
  });

  it('sends nothing for a language the form shouldn’t have sent', async () => {
    const { insert, rpc } = client('product');
    expect(
      await browserProductDocs.addVersion({ language: 'product-draft', title: 'x', html: '<body>x</body>' }),
    ).toEqual({ ok: false, problem: 'bad-language' });
    expect(rpc).not.toHaveBeenCalled();
    expect(insert).not.toHaveBeenCalled();
  });
});
