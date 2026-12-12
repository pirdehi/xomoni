// @vitest-environment happy-dom
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { BrandBookSwitchProvider, useBrandBookOn } from './brand-book-switch';

function Probe() {
  return <span>{useBrandBookOn() ? 'on' : 'off'}</span>;
}

describe('the brand book’s switch on the client (#687)', () => {
  it('is off outside the provider, so nothing links to a brand page by default', () => {
    render(<Probe />);
    expect(screen.getByText('off')).toBeInTheDocument();
  });

  it('passes down what the server decided, on or off', () => {
    const { unmount } = render(
      <BrandBookSwitchProvider on>
        <Probe />
      </BrandBookSwitchProvider>,
    );
    expect(screen.getByText('on')).toBeInTheDocument();
    unmount();
    render(
      <BrandBookSwitchProvider on={false}>
        <Probe />
      </BrandBookSwitchProvider>,
    );
    expect(screen.getByText('off')).toBeInTheDocument();
  });
});
