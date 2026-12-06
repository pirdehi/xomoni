// @vitest-environment happy-dom
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { PaintedTitle } from './painted-title';

describe('PaintedTitle, a title as the hero writes its questions (ADR-0058)', () => {
  it('sets the last word in italic over a squiggle, without changing the heading’s text', () => {
    render(
      <h1>
        <PaintedTitle title="Sign in to Xomoni" />
      </h1>,
    );

    const heading = screen.getByRole('heading', { level: 1, name: 'Sign in to Xomoni' });
    expect(heading).toHaveTextContent(/^Sign in to Xomoni$/);
    expect(heading.querySelector('em')).toHaveTextContent(/^Xomoni$/);
    const squiggle = heading.querySelector('[data-accent] svg');
    expect(squiggle).toHaveAttribute('aria-hidden', 'true');
    expect(squiggle).toHaveAttribute('focusable', 'false');
  });

  it('leaves a title of one word plain', () => {
    render(
      <h1>
        <PaintedTitle title="Welcome" />
      </h1>,
    );

    const heading = screen.getByRole('heading', { name: 'Welcome' });
    expect(heading.querySelector('em')).toBeNull();
    expect(heading.querySelector('svg')).toBeNull();
  });
});
