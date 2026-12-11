// @vitest-environment happy-dom
import { render, screen } from '@testing-library/react';
import { SKY_ICONS, SKY_ICON_NAMES } from '@xomoni/sky-material';
import { describe, expect, it } from 'vitest';
import { SkyIcon } from './sky-icon';

describe('SkyIcon, Sky material’s icons (ADR-0064)', () => {
  it.each(SKY_ICON_NAMES)('draws %s as its filled paths on the 24 grid, in the text’s colour', (name) => {
    const { container } = render(<SkyIcon name={name} />);
    const svg = container.querySelector('svg');
    expect(svg).not.toBeNull();
    expect(svg).toHaveAttribute('viewBox', '0 0 24 24');
    expect(svg).toHaveAttribute('fill', 'currentColor');
    expect(svg).toHaveAttribute('data-sky-icon', name);
    const paths = [...container.querySelectorAll('path')];
    expect(paths).toHaveLength(SKY_ICONS[name].length);
    paths.forEach((path, i) => {
      const expected = SKY_ICONS[name][i];
      expect(path.getAttribute('d')).toBe(expected?.d);
      expect(path.getAttribute('fill-rule')).toBe(expected?.rule);
      expect(path.getAttribute('clip-rule')).toBe(expected?.rule);
    });
  });

  it('is 24 px by default, or the size it is given', () => {
    const { container, rerender } = render(<SkyIcon name="home" />);
    const svg = () => container.querySelector('svg');
    expect(svg()).toHaveAttribute('width', '24');
    expect(svg()).toHaveAttribute('height', '24');
    rerender(<SkyIcon name="home" size={16} />);
    expect(svg()).toHaveAttribute('width', '16');
    expect(svg()).toHaveAttribute('height', '16');
  });

  it('is hidden from assistive technology without a label, and never takes focus', () => {
    const { container } = render(<SkyIcon name="search" />);
    const svg = container.querySelector('svg');
    expect(svg).toHaveAttribute('aria-hidden', 'true');
    expect(svg).toHaveAttribute('focusable', 'false');
    expect(svg).not.toHaveAttribute('role');
    expect(svg).not.toHaveAttribute('aria-label');
    expect(screen.queryByRole('img')).toBeNull();
  });

  it('is an image named by its label when it stands alone', () => {
    render(<SkyIcon name="close" label="Close" />);
    const icon = screen.getByRole('img', { name: 'Close' });
    expect(icon).not.toHaveAttribute('aria-hidden');
  });

  it('takes a class and inline styles, such as its colour', () => {
    const { container } = render(<SkyIcon name="sun-mark" className="mark" style={{ color: 'rgb(253, 176, 34)' }} />);
    const svg = container.querySelector('svg');
    expect(svg).toHaveClass('mark');
    expect(svg).toHaveStyle({ color: 'rgb(253, 176, 34)' });
  });
});
