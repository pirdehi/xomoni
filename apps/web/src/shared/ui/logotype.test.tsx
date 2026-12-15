// @vitest-environment happy-dom
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Logotype, isLogotypeName, withLogotype } from './logotype';
import css from './logotype.module.css';

describe('Logotype, the name in a line of text (#613, #623, ADR-0054)', () => {
  it('draws the mark and the letters as pictures no one reads, and keeps the word for screen readers', () => {
    render(
      <h1>
        Install <Logotype />
      </h1>,
    );

    const heading = screen.getByRole('heading', { level: 1, name: 'Install Xomoni' });
    const logotype = heading.querySelector<HTMLElement>('[data-logotype]');
    expect(logotype).toHaveClass(css.logotype!);
    expect(logotype?.querySelector('[data-logotype-mark]')).toHaveAttribute('aria-hidden', 'true');
    expect(logotype?.querySelector('[data-logotype-letters]')).toHaveAttribute('aria-hidden', 'true');
    expect(logotype?.querySelector(`.${css.name!}`)).toHaveTextContent(/^Xomoni$/);
    expect(heading).toHaveTextContent(/^Install Xomoni$/);
    // No drawing in the page: nothing with an id, no SVG, that another copy could meet.
    expect(logotype?.querySelector('[id], svg')).toBeNull();
  });
});

describe('withLogotype', () => {
  it('draws every whole word Xomoni, and nothing that only contains it', () => {
    const { container } = render(<p>{withLogotype('Xomoni and XomoniPlus by Xomoni')}</p>);

    expect(container.querySelectorAll('[data-logotype]')).toHaveLength(2);
    expect(container.querySelector('p')).toHaveTextContent(/^Xomoni and XomoniPlus by Xomoni$/);
  });

  it('leaves text without the name as it was', () => {
    expect(withLogotype('Reset your password')).toEqual(['Reset your password']);
    expect(withLogotype('')).toEqual([]);
  });
});

describe('isLogotypeName', () => {
  it('knows the name, and only the whole name', () => {
    expect(isLogotypeName('Xomoni')).toBe(true);
    expect(isLogotypeName('xomoni')).toBe(false);
    expect(isLogotypeName('Xomoni’s')).toBe(false);
    expect(isLogotypeName('')).toBe(false);
  });
});
