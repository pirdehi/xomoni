// @vitest-environment happy-dom
import { render, screen } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { DashboardShot, SHOT_ALT } from './dashboard-shot';

describe('DashboardShot, the extension’s Home as a picture (#239, #243)', () => {
  it('describes what it shows in words, with nothing a visitor could take for a promise', () => {
    expect(SHOT_ALT).toBe(
      'Xomoni’s Home for an X account: a paused job to resume, and what is still on the account and what Xomoni removed.',
    );
  });

  it('is one image, named by its description, loaded lazily below the fold, with the given class', () => {
    render(<DashboardShot className="shot" />);

    const image = screen.getByRole('img', { name: SHOT_ALT });
    expect(screen.getAllByRole('img')).toHaveLength(1);
    expect(image).toHaveAttribute('src', expect.stringContaining('overview.png'));
    expect(image).toHaveAttribute('width', '1440');
    expect(image).toHaveAttribute('height', '1000');
    expect(image).toHaveAttribute('loading', 'lazy');
    expect(image).toHaveClass('shot');
  });

  it('offers the narrow shot on a phone first, in both schemes, then the dark one, so the first that matches wins', () => {
    const { container } = render(<DashboardShot />);

    const sources = [...container.querySelectorAll('picture > source')];
    expect(sources.map((source) => source.getAttribute('media'))).toEqual([
      '(max-width: 639px) and (prefers-color-scheme: dark)',
      '(max-width: 639px)',
      '(prefers-color-scheme: dark)',
    ]);
    expect(sources[0]?.getAttribute('srcset')).toContain('overview-narrow-dark.png');
    expect(sources[1]?.getAttribute('srcset')).toContain('overview-narrow.png');
    expect(sources[1]?.getAttribute('srcset')).not.toContain('dark');
    expect(sources[2]?.getAttribute('srcset')).toContain('overview-dark.png');
    // Each phone source keeps its own size, so the page holds the right space for it.
    for (const narrow of sources.slice(0, 2)) {
      expect(narrow).toHaveAttribute('width', '920');
      expect(narrow).toHaveAttribute('height', '1160');
    }
    expect(sources[2]).not.toHaveAttribute('width');
  });

  it('is plain markup a server component can send, served from this site only', () => {
    const html = renderToStaticMarkup(<DashboardShot />);
    expect(html.startsWith('<picture>')).toBe(true);
    expect(html).not.toMatch(/<script|on[a-z]+=|javascript:/i);
    expect(html).not.toMatch(/https?:\/\//);
  });
});
