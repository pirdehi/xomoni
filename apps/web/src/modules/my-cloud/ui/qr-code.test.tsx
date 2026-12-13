// @vitest-environment happy-dom
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { encode } from 'uqr';
import { QR_QUIET_ZONE, QrCode, qrPath } from './qr-code';

const LINK = 'tg://login?token=AQIDBAUGBwgJCgsMDQ4PEA';

describe('a QR code drawn as React elements (#698)', () => {
  it('draws each row’s runs of dark modules as rectangles, offset by the quiet zone', () => {
    expect(
      qrPath(
        [
          [true, true, false, true],
          [false, false, false, false],
          [false, true, true, true],
        ],
        0,
      ),
    ).toBe('M0 0h2v1h-2zM3 0h1v1h-1zM1 2h3v1h-3z');
    expect(qrPath([[true]])).toBe(`M${String(QR_QUIET_ZONE)} ${String(QR_QUIET_ZONE)}h1v1h-1z`);
    expect(qrPath([[false, false]])).toBe('');
  });

  it('draws the link’s code, named for assistive technology, with a quiet zone, and no markup parsed', () => {
    const { container } = render(<QrCode value={LINK} label="QR code to sign in to Telegram" />);
    const svg = screen.getByRole('img', { name: 'QR code to sign in to Telegram' });
    const qr = encode(LINK, { ecc: 'M', border: 0 });
    const size = qr.size + QR_QUIET_ZONE * 2;
    expect(svg).toHaveAttribute('viewBox', `0 0 ${String(size)} ${String(size)}`);
    expect(svg).toHaveAttribute('data-qr-modules', String(qr.size));
    expect(container.querySelector('path')).toHaveAttribute('d', qrPath(qr.data));
    // White paper under dark ink, in both themes.
    expect(container.querySelector('rect')).toHaveAttribute('fill', '#FFFFFF');
    expect(container.querySelector('path')).toHaveAttribute('fill', '#121514');
  });

  it('changes with the link', () => {
    const { container, rerender } = render(<QrCode value={LINK} label="QR" />);
    const before = container.querySelector('path')?.getAttribute('d');
    rerender(<QrCode value={`${LINK}x`} label="QR" />);
    expect(container.querySelector('path')?.getAttribute('d')).not.toBe(before);
  });
});
