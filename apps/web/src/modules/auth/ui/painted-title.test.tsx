// @vitest-environment happy-dom
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import css from '@/shared/ui/logotype.module.css';
import { PaintedTitle } from './painted-title';

/** Renders `title` in an h1, as the painted frames do, and returns the heading by the name it must keep. */
function heading(title: string): HTMLElement {
  render(
    <h1>
      <PaintedTitle title={title} />
    </h1>,
  );
  return screen.getByRole('heading', { level: 1, name: title });
}

describe('PaintedTitle, a title as the hero writes its questions (ADR-0058)', () => {
  it('sets the last word in italic over a squiggle, without changing the heading’s text', () => {
    const h = heading('Reset your password');

    expect(h).toHaveTextContent(/^Reset your password$/);
    expect(h.querySelector('em')).toHaveTextContent(/^password$/);
    const squiggle = h.querySelector('[data-accent] svg');
    expect(squiggle).toHaveAttribute('aria-hidden', 'true');
    expect(squiggle).toHaveAttribute('focusable', 'false');
  });

  it('leaves a title of one word plain', () => {
    const h = heading('Welcome');

    expect(h.querySelector('em')).toBeNull();
    expect(h.querySelector('svg')).toBeNull();
  });
});

describe('PaintedTitle, the name as the logotype (#613, ADR-0054)', () => {
  it('draws the name as the logotype, the mark for the X, and keeps the word for screen readers', () => {
    const h = heading('Sign in to Xomoni');

    const logotype = h.querySelector<HTMLElement>('[data-logotype]');
    expect(logotype).toHaveClass(css.logotype!);
    // The mark and the letters are pictures no one reads; the word is there, out of sight.
    expect(logotype?.querySelector('[data-logotype-mark]')).toHaveAttribute('aria-hidden', 'true');
    expect(logotype?.querySelector('[data-logotype-letters]')).toHaveAttribute('aria-hidden', 'true');
    expect(logotype?.querySelector(`.${css.name!}`)).toHaveTextContent(/^Xomoni$/);
    expect(h).toHaveTextContent(/^Sign in to Xomoni$/);
  });

  it('never slants or underlines the logotype: a title that ends with the name has no italic word', () => {
    const h = heading('Welcome to Xomoni');

    expect(h.querySelector('[data-logotype]')).not.toBeNull();
    expect(h.querySelector('em')).toBeNull();
    expect(h.querySelector('[data-accent]')).toBeNull();
    expect(h.querySelector('svg')).toBeNull();
  });

  it('keeps the italic on the last word when the name comes before it', () => {
    const h = heading('Create your Xomoni account');

    expect(h.querySelectorAll('[data-logotype]')).toHaveLength(1);
    expect(h.querySelector('em')).toHaveTextContent(/^account$/);
    expect(h.querySelector('[data-accent] [data-logotype]')).toBeNull();
    expect(h).toHaveTextContent(/^Create your Xomoni account$/);
  });

  it('draws every whole word Xomoni, and nothing that only contains it', () => {
    const h = heading('Xomoni and XomoniPlus by Xomoni today');

    expect(h.querySelectorAll('[data-logotype]')).toHaveLength(2);
    expect(h).toHaveTextContent(/^Xomoni and XomoniPlus by Xomoni today$/);
    expect(h.querySelector('em')).toHaveTextContent(/^today$/);
  });

  it('draws a title that is only the name as the logotype alone', () => {
    const h = heading('Xomoni');

    expect(h.querySelectorAll('[data-logotype]')).toHaveLength(1);
    expect(h.querySelector('em')).toBeNull();
  });

  it('leaves a title without the name as it was', () => {
    const h = heading('Two-step verification');

    expect(h.querySelector('[data-logotype]')).toBeNull();
    expect(h.querySelector('em')).toHaveTextContent(/^verification$/);
  });
});
