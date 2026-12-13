// @vitest-environment happy-dom
import { render, screen } from '@testing-library/react';
import type { ComponentProps } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { PlaceLink } from './place-link';

// Next.js's client-side link, marked, so the test sees which of the two a place gets.
vi.mock('next/link', () => ({
  default: (props: ComponentProps<'a'>) => <a data-client-link="" {...props} />,
}));

describe('a place’s link in the menus (#698)', () => {
  it('is Next.js’s client-side link for an ordinary place', () => {
    render(
      <PlaceLink href="/brand/tests" className="tab" aria-current="page">
        My Discovery
      </PlaceLink>,
    );
    const link = screen.getByRole('link', { name: 'My Discovery' });
    expect(link).toHaveAttribute('data-client-link');
    expect(link).not.toHaveAttribute('data-full-load');
    expect(link).toHaveAttribute('href', '/brand/tests');
    expect(link).toHaveAttribute('aria-current', 'page');
    expect(link).toHaveClass('tab');
  });

  it('is a plain anchor, a full page load, for a place with a policy of its own (My Cloud, ADR-0067 §10)', () => {
    render(
      <PlaceLink href="/brand/cloud" reload className="tab">
        My Cloud
      </PlaceLink>,
    );
    const link = screen.getByRole('link', { name: 'My Cloud' });
    expect(link).not.toHaveAttribute('data-client-link');
    expect(link).toHaveAttribute('data-full-load');
    expect(link).toHaveAttribute('href', '/brand/cloud');
    expect(link).toHaveClass('tab');
  });

  it('is the client-side link when reload is false', () => {
    render(
      <PlaceLink href="/brand/book" reload={false}>
        My Brand Book
      </PlaceLink>,
    );
    expect(screen.getByRole('link', { name: 'My Brand Book' })).toHaveAttribute('data-client-link');
  });
});
