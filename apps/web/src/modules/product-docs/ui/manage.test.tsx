// @vitest-environment happy-dom
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { resetNavigation, router } from '@test/fakes/navigation';
import { browserProductDocs } from '../client/product-docs';
import { ADD_PROBLEM_MESSAGES } from '../domain/document';
import { ProductDocsManage } from './manage';

vi.mock('../client/product-docs', () => ({ browserProductDocs: { addVersion: vi.fn() } }));

const addVersion = vi.mocked(browserProductDocs.addVersion);

const versions = {
  fa: [
    { id: 2, slug: 'product', title: 'موتور برند v2', createdAt: '2026-11-28T10:00:00Z' },
    { id: 1, slug: 'product', title: 'موتور برند v1', createdAt: '2026-11-27T09:30:00Z' },
  ],
  en: [{ id: 5, slug: 'product-en', title: 'Brand engine', createdAt: '2026-11-29T08:00:00Z' }],
};

async function upload(title: string, html: string, language?: 'Persian' | 'English') {
  if (language) await userEvent.click(screen.getByRole('radio', { name: language }));
  await userEvent.type(screen.getByRole('textbox', { name: /Title/ }), title);
  await userEvent.upload(screen.getByLabelText(/HTML file/), new File([html], 'doc.html', { type: 'text/html' }));
  await userEvent.click(screen.getByRole('button', { name: 'Save version' }));
}

describe('ProductDocsManage', () => {
  beforeEach(() => {
    resetNavigation();
    addVersion.mockReset();
  });

  it('says the newest version of each language is public, at its own address', () => {
    render(<ProductDocsManage versions={versions} />);
    const section = screen.getByRole('region', { name: 'Public addresses' });
    expect(section).toHaveTextContent('The newest version of each language is public');
    expect(within(section).getByRole('link', { name: '/product/document?lang=fa' })).toHaveAttribute(
      'href',
      '/product/document?lang=fa',
    );
    expect(within(section).getByRole('link', { name: '/product/document?lang=en' })).toHaveAttribute(
      'href',
      '/product/document?lang=en',
    );
  });

  it('lists each language’s versions newest first, the first as current, each opening its own page', () => {
    render(<ProductDocsManage versions={versions} />);
    const persian = screen.getByRole('table', { name: 'Persian' });
    const english = screen.getByRole('table', { name: 'English' });
    expect(within(persian).getAllByRole('row')).toHaveLength(3);
    expect(within(english).getAllByRole('row')).toHaveLength(2);

    const current = within(persian).getByRole('row', { name: /موتور برند v2/ });
    const older = within(persian).getByRole('row', { name: /موتور برند v1/ });
    expect(current).toHaveTextContent('موتور برند v2 · current');
    expect(current).toHaveTextContent('28 Nov 2026, 10:00 UTC');
    expect(older).not.toHaveTextContent('current');
    expect(within(current).getByRole('link', { name: 'Open' })).toHaveAttribute('href', '/product/document?lang=fa');
    expect(within(older).getByRole('link', { name: 'Open' })).toHaveAttribute('href', '/product/document?v=1');
    // Persian titles keep their own direction.
    expect(within(current).getByText('موتور برند v2')).toHaveAttribute('dir', 'auto');

    const englishCurrent = within(english).getByRole('row', { name: /Brand engine/ });
    expect(englishCurrent).toHaveTextContent('current');
    expect(within(englishCurrent).getByRole('link', { name: 'Open' })).toHaveAttribute(
      'href',
      '/product/document?lang=en',
    );
    // The sandboxed document is a whole page of its own: it opens beside the console, not in place of it (#516).
    for (const link of screen.getAllByRole('link')) expect(link).toHaveAttribute('target', '_blank');
  });

  it('says so when a language has no version yet', () => {
    render(<ProductDocsManage versions={{ fa: versions.fa, en: [] }} />);
    expect(screen.getByText('No English version yet.')).toBeInTheDocument();
    expect(screen.queryByRole('table', { name: 'English' })).not.toBeInTheDocument();
    expect(screen.getByRole('table', { name: 'Persian' })).toBeInTheDocument();
  });

  it('offers Persian and English, Persian first and chosen', () => {
    render(<ProductDocsManage versions={versions} />);
    const radios = screen.getAllByRole('radio');
    expect(radios.map((radio) => radio.getAttribute('value'))).toEqual(['fa', 'en']);
    expect(screen.getByRole('radio', { name: 'Persian' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'English' })).not.toBeChecked();
  });

  it('uploads a Persian version by default, confirms it and refreshes the list', async () => {
    addVersion.mockResolvedValue({
      ok: true,
      language: 'fa',
      version: { id: 3, slug: 'product', title: 'v3', createdAt: '2026-11-28T12:00:00Z' },
    });
    render(<ProductDocsManage versions={versions} />);

    await upload('v3', '<html><body>three</body></html>');

    expect(await screen.findByRole('status')).toHaveTextContent('Saved “v3” as the current Persian version.');
    expect(addVersion).toHaveBeenCalledWith({ language: 'fa', title: 'v3', html: '<html><body>three</body></html>' });
    expect(router.refresh).toHaveBeenCalledOnce();
    // The title is cleared for the next one; the language stays.
    expect(screen.getByRole('textbox', { name: /Title/ })).toHaveValue('');
    expect(screen.getByRole('radio', { name: 'Persian' })).toBeChecked();
  });

  it('uploads an English version when English is chosen, and keeps English for the next one', async () => {
    addVersion.mockResolvedValue({
      ok: true,
      language: 'en',
      version: { id: 6, slug: 'product-en', title: 'Brand engine v2', createdAt: '2026-11-29T12:00:00Z' },
    });
    render(<ProductDocsManage versions={versions} />);

    await upload('Brand engine v2', '<html><body>en</body></html>', 'English');

    expect(await screen.findByRole('status')).toHaveTextContent(
      'Saved “Brand engine v2” as the current English version.',
    );
    expect(addVersion).toHaveBeenCalledWith({
      language: 'en',
      title: 'Brand engine v2',
      html: '<html><body>en</body></html>',
    });
    expect(screen.getByRole('radio', { name: 'English' })).toBeChecked();
  });

  it('shows why a version was refused, and refreshes nothing', async () => {
    addVersion.mockResolvedValue({ ok: false, problem: 'not-html' });
    render(<ProductDocsManage versions={versions} />);

    await upload('Notes', '# not a page');

    expect(await screen.findByRole('alert')).toHaveTextContent(ADD_PROBLEM_MESSAGES['not-html']);
    expect(router.refresh).not.toHaveBeenCalled();
  });

  it('shows a refused language and a refused person the same way', async () => {
    for (const problem of ['bad-language', 'forbidden'] as const) {
      addVersion.mockResolvedValue({ ok: false, problem });
      const { unmount } = render(<ProductDocsManage versions={versions} />);
      await upload('x', '<body>x</body>', 'English');
      expect(await screen.findByRole('alert')).toHaveTextContent(ADD_PROBLEM_MESSAGES[problem]);
      unmount();
    }
    expect(router.refresh).not.toHaveBeenCalled();
  });
});
