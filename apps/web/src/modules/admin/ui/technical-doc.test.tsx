// @vitest-environment happy-dom
import { render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetNavigation, setLocation } from '@test/fakes/navigation';
import { REPOSITORY_BLOB } from '../domain/markdown';
import { TechnicalDoc } from './technical-doc';

const SAMPLE = `# Xomoni technical documentation

The **intro**, with \`code\` and [the architecture](ARCHITECTURE.md).

## 1. Frontend

Next.js, see [CI/CD](#2-cicd) and [Next.js](https://nextjs.org/docs).

### Stack

| Layer | Tool |
| --- | --- |
| UI | Fluent UI |

- one
  - nested
1. first

\`\`\`bash
npm run verify
<script>alert(1)</script>
\`\`\`

> **Note:** a quote.

---

## 2. CI/CD

A [bad link](javascript:alert(1)) and <img src=x onerror=alert(1)>.
`;

beforeEach(() => {
  resetNavigation();
  setLocation('/product/technical-doc');
});

describe('TechnicalDoc (#646)', () => {
  it('is titled Technical doc and links the file on GitHub in a new tab', () => {
    render(<TechnicalDoc markdown={SAMPLE} />);
    expect(screen.getByRole('heading', { level: 1, name: 'Technical doc' })).toBeTruthy();
    const source = screen.getByRole('link', { name: /docs\/TECHNICAL\.md/ });
    expect(source.getAttribute('href')).toBe(`${REPOSITORY_BLOB}docs/TECHNICAL.md`);
    expect(source.getAttribute('target')).toBe('_blank');
    expect(source.getAttribute('rel')).toBe('noopener noreferrer');
  });

  it('leaves the Markdown’s own title out, since the page heading says it', () => {
    render(<TechnicalDoc markdown={SAMPLE} />);
    expect(screen.queryByRole('heading', { name: 'Xomoni technical documentation' })).toBeNull();
    const article = screen.getByRole('article', { name: 'Technical doc' });
    expect(article.querySelector('p')?.textContent).toBe('The intro, with code and the architecture.');
  });

  it('lists the contents by section, each linking its heading’s anchor', () => {
    render(<TechnicalDoc markdown={SAMPLE} />);
    const contents = screen.getByRole('navigation', { name: 'Contents' });
    const links = within(contents).getAllByRole('link');
    expect(links.map((link) => [link.textContent, link.getAttribute('href')])).toEqual([
      ['1. Frontend', '#1-frontend'],
      ['Stack', '#stack'],
      ['2. CI/CD', '#2-cicd'],
    ]);
    for (const link of links) expect(document.getElementById(link.getAttribute('href')!.slice(1))).toBeTruthy();
  });

  it('draws headings, a table, lists, code, a quote and a rule as elements', () => {
    render(<TechnicalDoc markdown={SAMPLE} />);
    const article = screen.getByRole('article', { name: 'Technical doc' });
    expect(within(article).getByRole('heading', { level: 2, name: '1. Frontend' }).id).toBe('1-frontend');
    expect(within(article).getByRole('heading', { level: 3, name: 'Stack' }).id).toBe('stack');
    const table = within(article).getByRole('region', { name: 'Table: Layer, Tool' });
    expect(table.getAttribute('tabindex')).toBe('0');
    expect(
      within(table)
        .getAllByRole('columnheader')
        .map((th) => th.textContent),
    ).toEqual(['Layer', 'Tool']);
    expect(
      within(table)
        .getAllByRole('cell')
        .map((td) => td.textContent),
    ).toEqual(['UI', 'Fluent UI']);
    expect(article.querySelector('ul ul li')?.textContent).toBe('nested');
    expect(article.querySelector('ol li')?.textContent).toBe('first');
    const code = article.querySelector('pre');
    expect(code?.getAttribute('aria-label')).toBe('Code: bash');
    expect(code?.getAttribute('tabindex')).toBe('0');
    expect(code?.textContent).toBe('npm run verify\n<script>alert(1)</script>');
    expect(article.querySelector('blockquote strong')?.textContent).toBe('Note:');
    expect(article.querySelector('hr')).toBeTruthy();
  });

  it('opens a relative link on GitHub and the web in a new tab, keeps an anchor on the page', () => {
    render(<TechnicalDoc markdown={SAMPLE} />);
    const article = screen.getByRole('article', { name: 'Technical doc' });
    const architecture = within(article).getByRole('link', { name: /the architecture/ });
    expect(architecture.getAttribute('href')).toBe(`${REPOSITORY_BLOB}docs/ARCHITECTURE.md`);
    expect(architecture.getAttribute('target')).toBe('_blank');
    expect(within(architecture).getByLabelText('(opens in a new tab)')).toBeTruthy();
    expect(
      within(article)
        .getByRole('link', { name: /Next\.js/ })
        .getAttribute('href'),
    ).toBe('https://nextjs.org/docs');
    const anchor = within(article).getByRole('link', { name: 'CI/CD' });
    expect(anchor.getAttribute('href')).toBe('#2-cicd');
    expect(anchor.getAttribute('target')).toBeNull();
  });

  it('never renders HTML from the text, and draws a dangerous link as plain text', () => {
    render(<TechnicalDoc markdown={SAMPLE} />);
    expect(document.querySelector('script')).toBeNull();
    expect(document.querySelector('img')).toBeNull();
    expect(screen.getByText(/<img src=x onerror=alert\(1\)>/)).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'bad link' })).toBeNull();
    expect(screen.getByText(/bad link/)).toBeTruthy();
    for (const link of screen.getAllByRole('link')) expect(link.getAttribute('href')).toMatch(/^(#|https:\/\/)/);
  });

  it('offers nothing to change: no button, field or form', () => {
    render(<TechnicalDoc markdown={SAMPLE} />);
    expect(screen.queryAllByRole('button')).toHaveLength(0);
    expect(screen.queryAllByRole('textbox')).toHaveLength(0);
    expect(document.querySelector('form')).toBeNull();
  });

  it('draws an empty document as the heading alone, with no contents', () => {
    render(<TechnicalDoc markdown="" />);
    expect(screen.getByRole('heading', { level: 1, name: 'Technical doc' })).toBeTruthy();
    expect(screen.queryByRole('navigation', { name: 'Contents' })).toBeNull();
  });
});

describe('TechnicalDoc opened at a section (#646)', () => {
  const scrolled: Element[] = [];

  beforeEach(() => {
    scrolled.length = 0;
    vi.spyOn(Element.prototype, 'scrollIntoView').mockImplementation(function (this: Element) {
      scrolled.push(this);
    });
  });
  afterEach(() => {
    vi.restoreAllMocks();
    window.history.replaceState(null, '', '/product/technical-doc');
  });

  it('brings the heading the address names into view once the page is drawn', () => {
    window.history.replaceState(null, '', '/product/technical-doc#2-cicd');
    render(<TechnicalDoc markdown={SAMPLE} />);
    expect(scrolled.map((element) => element.id)).toEqual(['2-cicd']);
  });

  it('follows a later change of the anchor, as Back and Forward make, and stops once the page is gone', () => {
    const { unmount } = render(<TechnicalDoc markdown={SAMPLE} />);
    expect(scrolled).toEqual([]);
    window.history.replaceState(null, '', '/product/technical-doc#2-cicd');
    window.dispatchEvent(new HashChangeEvent('hashchange'));
    expect(scrolled.map((element) => element.id)).toEqual(['2-cicd']);
    unmount();
    window.dispatchEvent(new HashChangeEvent('hashchange'));
    expect(scrolled).toHaveLength(1);
  });

  it('goes back to the top once the address has no anchor left, as Back to the page’s own address makes', () => {
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
    window.history.replaceState(null, '', '/product/technical-doc');
    render(<TechnicalDoc markdown={SAMPLE} />);
    expect(scrollTo).not.toHaveBeenCalled();
    window.dispatchEvent(new HashChangeEvent('hashchange'));
    expect(scrollTo).toHaveBeenCalledWith(0, 0);
    window.history.replaceState(null, '', '/product/technical-doc#nowhere');
    window.dispatchEvent(new HashChangeEvent('hashchange'));
    expect(scrollTo).toHaveBeenCalledTimes(1);
    expect(scrolled).toEqual([]);
  });

  it('moves nowhere for no anchor, an anchor the page lacks, markup, or one that can’t be decoded', () => {
    for (const hash of ['', '#', '#nowhere', '#%3Cimg%20src%3Dx%3E', '#%E0%A4%A']) {
      window.history.replaceState(null, '', `/product/technical-doc${hash}`);
      const { unmount } = render(<TechnicalDoc markdown={SAMPLE} />);
      unmount();
    }
    expect(scrolled).toEqual([]);
  });
});
