// @vitest-environment happy-dom
import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { SAMPLE_PUBLIC_TEST } from '../domain/sample-test-v2';
import { V2_WORDS } from './v2-content';
import { SOURCE_LINK, SourcesList, siteOf } from './v2-sources';

describe('SourcesList (#617)', () => {
  it('lists every source under its heading, each link in a new tab, nofollow, without the referrer', () => {
    render(<SourcesList test={SAMPLE_PUBLIC_TEST} />);
    const section = screen.getByRole('region', { name: V2_WORDS.sourcesTitle });
    const items = within(section).getAllByRole('listitem');
    expect(items).toHaveLength(SAMPLE_PUBLIC_TEST.references.length + 1);
    const links = within(section).getAllByRole('link');
    expect(links).toHaveLength(2);
    for (const link of links) {
      expect(link).toHaveAttribute('target', '_blank');
      expect(link).toHaveAttribute('rel', 'nofollow noopener noreferrer');
    }
    expect(links[0]).toHaveAttribute('href', 'https://example.org/values-study');
    expect(within(section).getByText(/Sample reference with no link/)).toBeInTheDocument();
    expect(within(section).getByText(/Sample credit/)).toBeInTheDocument();
    expect(SOURCE_LINK.rel).toBe('nofollow noopener noreferrer');
  });

  it('shows the credit’s links the same way, and nothing for a test without sources', () => {
    const { rerender } = render(
      <SourcesList test={{ references: [], attribution: { text: 'Credit.', urls: ['https://example.org/pool'] } }} />,
    );
    const link = screen.getByRole('link', { name: 'example.org' });
    expect(link).toHaveAttribute('href', 'https://example.org/pool');
    expect(link).toHaveAttribute('rel', 'nofollow noopener noreferrer');
    expect(link).toHaveAttribute('target', '_blank');
    expect(screen.getByRole('listitem')).toHaveTextContent('Credit. Links: example.org.');
    rerender(<SourcesList test={{ references: [] }} />);
    expect(screen.queryByRole('region')).toBeNull();
  });

  it('names a credit link by its site, and shows an address it can’t read as it is', () => {
    expect(siteOf('https://www.psycharchives.org/handle/20.500.12034/2076')).toBe('psycharchives.org');
    expect(siteOf('https://doi.org/10.1016/j.jrp.2014.05.003')).toBe('doi.org');
    expect(siteOf('not a url')).toBe('not a url');
  });
});
