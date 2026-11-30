// @vitest-environment happy-dom
import { render, screen, within } from '@testing-library/react';
import { useEffect } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { FeatureAccess } from '../domain/plan';
import { PREVIEW_BADGE, PREVIEW_LINE } from './content';
import { PlanGate, PlanMark, UNCHECKED, planMarkWords } from './plan-gate';

// The website's one gate of a paid part (#423, CB.4.4, ADR-0042): it draws the server's answer, and a closed part never
// mounts what it holds.

const PREVIEW: FeatureAccess = { open: true, mark: 'preview', needs: 'plus' };
const PLUS: FeatureAccess = { open: true, mark: 'plan', needs: 'plus' };
const NO_PAYWALL: FeatureAccess = { open: true, mark: null, needs: 'plus' };
const FREE: FeatureAccess = { open: false, reason: 'plan', needs: 'plus', pricing: true };
const UNAVAILABLE: FeatureAccess = { open: false, reason: 'unavailable', needs: 'plus', pricing: true };

/** What the gate holds: it says when it mounts, as a part that reads Xomoni would read. */
function Held({ mounted }: { mounted: () => void }) {
  useEffect(mounted, [mounted]);
  return <p>The paid part</p>;
}

function gate(access: FeatureAccess) {
  const mounted = vi.fn();
  render(
    <PlanGate access={access} what="Reach on xomoni.com" closed={<button type="button">Open Reach in Xomoni</button>}>
      <Held mounted={mounted} />
    </PlanGate>,
  );
  return mounted;
}

describe('planMarkWords', () => {
  it('says Plus · preview before sales open, Plus after, and nothing when closed or without the paywall', () => {
    expect(planMarkWords(PREVIEW)).toBe(PREVIEW_BADGE);
    expect(planMarkWords(PLUS)).toBe('Plus');
    expect(planMarkWords({ open: true, mark: 'plan', needs: 'pro' })).toBe('Pro');
    expect(planMarkWords(NO_PAYWALL)).toBeNull();
    expect(planMarkWords(FREE)).toBeNull();
    expect(planMarkWords(UNAVAILABLE)).toBeNull();
  });
});

describe('PlanMark', () => {
  it('draws the badge, or nothing', () => {
    const { unmount } = render(<PlanMark access={PREVIEW} />);
    expect(screen.getByText('Plus · preview')).toBeInTheDocument();
    unmount();
    const { container } = render(<PlanMark access={FREE} />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe('PlanGate (#423, CB.4.4)', () => {
  it('before sales open, shows the part, marked Plus · preview, and says every Plus feature is a preview', () => {
    const mounted = gate(PREVIEW);
    expect(screen.getByText('The paid part')).toBeInTheDocument();
    expect(mounted).toHaveBeenCalledOnce();
    expect(screen.getByText('Plus · preview')).toBeInTheDocument();
    expect(screen.getByText(`Reach on xomoni.com is part of Plus. ${PREVIEW_LINE}`)).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Part of Plus' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Open Reach in Xomoni' })).not.toBeInTheDocument();
  });

  it('on Plus, shows the part, marked Plus, with no preview', () => {
    const mounted = gate(PLUS);
    expect(mounted).toHaveBeenCalledOnce();
    expect(screen.getByText('Plus')).toBeInTheDocument();
    expect(screen.getByText('Reach on xomoni.com is part of Plus, which your plan includes.')).toBeInTheDocument();
    expect(screen.queryByText(/preview/)).not.toBeInTheDocument();
  });

  it('without the paywall, shows the part with no mark at all', () => {
    const mounted = gate(NO_PAYWALL);
    expect(mounted).toHaveBeenCalledOnce();
    expect(screen.queryByText(/Plus/)).not.toBeInTheDocument();
  });

  it('on Free, never mounts the part: a calm card with See plans, and the data said to stay', () => {
    const mounted = gate(FREE);
    expect(mounted).not.toHaveBeenCalled();
    expect(screen.queryByText('The paid part')).not.toBeInTheDocument();
    const card = screen.getByRole('region', { name: 'Part of Plus' });
    expect(within(card).getByRole('heading', { level: 2, name: 'Part of Plus' })).toBeInTheDocument();
    expect(card).toHaveTextContent('Reach on xomoni.com is part of Plus. Your data stays in Xomoni either way.');
    expect(within(card).getByRole('link', { name: 'See plans' })).toHaveAttribute('href', '/pricing');
    expect(within(card).getByRole('button', { name: 'Open Reach in Xomoni' })).toBeInTheDocument();
    expect(screen.queryByText(/preview/)).not.toBeInTheDocument();
  });

  it('links to no plans while /pricing isn’t shown', () => {
    gate({ ...FREE, pricing: false });
    expect(screen.getByRole('region', { name: 'Part of Plus' })).toBeInTheDocument();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });

  it('says it couldn’t check a plan it couldn’t read, never Free, and mounts nothing', () => {
    const mounted = gate(UNAVAILABLE);
    expect(mounted).not.toHaveBeenCalled();
    const card = screen.getByRole('region', { name: 'We couldn’t check your plan' });
    expect(card).toHaveTextContent(
      'opens once your plan is checked. Reload the page in a moment. Nothing was deleted.',
    );
    expect(card.textContent).not.toMatch(/\bFree\b/);
    expect(within(card).queryByRole('link', { name: 'See plans' })).not.toBeInTheDocument();
    expect(within(card).getByRole('button', { name: 'Open Reach in Xomoni' })).toBeInTheDocument();
  });

  it('treats an answer no server gave as unchecked', () => {
    const mounted = gate(UNCHECKED);
    expect(mounted).not.toHaveBeenCalled();
    expect(screen.getByRole('region', { name: 'We couldn’t check your plan' })).toBeInTheDocument();
  });
});
