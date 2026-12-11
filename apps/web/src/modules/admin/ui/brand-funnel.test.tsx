// @vitest-environment happy-dom
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { FUNNEL_JSON } from '@test/fakes/admin-console';
import { parseFunnel } from '../domain/brand-journey';
import { BrandFunnelCard } from './brand-funnel';

const funnel = parseFunnel(FUNNEL_JSON);
const region = () => screen.getByRole('region', { name: 'Brand journey by stage' });

describe('BrandFunnelCard (#545)', () => {
  it('shows each stage in order, how many reached it and its share, and how many are at it now', () => {
    render(<BrandFunnelCard funnel={funnel} />);
    expect(region()).toHaveTextContent('Of 120 accounts: how many reached each stage, and how many are at it now.');
    const rows = within(screen.getByRole('list', { name: 'Brand journey by stage' })).getAllByRole('listitem');
    expect(rows).toHaveLength(8);
    expect(rows[0]).toHaveTextContent('Signed up120 reached (100%) · 40 here now');
    expect(rows[3]).toHaveTextContent('All four tests done35 reached (29%) · 10 here now');
    expect(rows[7]).toHaveTextContent('Brand book edited or exported5 reached (4%) · 5 here now');
  });

  it('draws each bar to scale on its track, the widest the stage everyone reached', () => {
    render(<BrandFunnelCard funnel={funnel} />);
    const tracks = [...region().querySelectorAll<HTMLElement>('li [data-funnel-track]')];
    expect(tracks).toHaveLength(8);
    // The track is a picture of the number beside it: hidden from screen readers, as the bar inside it is.
    for (const track of tracks) expect(track).toHaveAttribute('aria-hidden', 'true');
    const bars = tracks.map((track) => track.querySelector<HTMLElement>('[data-funnel-bar]'));
    expect(bars.map((b) => b?.style.width)).toEqual([
      '100%',
      `${(80 / 120) * 100}%`,
      '50%',
      `${(35 / 120) * 100}%`,
      `${(25 / 120) * 100}%`,
      `${(20 / 120) * 100}%`,
      '10%',
      `${(5 / 120) * 100}%`,
    ]);
  });

  it('gives every number as a table too, and back', async () => {
    render(<BrandFunnelCard funnel={funnel} />);
    await userEvent.click(screen.getByRole('button', { name: 'Show as table' }));
    const table = screen.getByRole('region', { name: 'Brand journey by stage, as a table' });
    expect(
      within(table)
        .getAllByRole('row')
        .map((r) => r.textContent),
    ).toEqual([
      'StageReachedOf all accountsAt it now',
      'Signed up120100%40',
      'Started (goal and consent)8067%20',
      'Testing6050%25',
      'All four tests done3529%10',
      'Interviewed2521%5',
      'Analysed2017%8',
      'Brand book ready1210%7',
      'Brand book edited or exported54%5',
    ]);
    expect(screen.getByRole('button', { name: 'Show as chart' })).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(screen.getByRole('button', { name: 'Show as chart' }));
    expect(screen.getByRole('list', { name: 'Brand journey by stage' })).toBeInTheDocument();
  });

  it('shows the eight stages at nothing before anyone signed up', () => {
    render(<BrandFunnelCard funnel={parseFunnel({})} />);
    expect(region()).toHaveTextContent('Of 0 accounts');
    const rows = within(screen.getByRole('list', { name: 'Brand journey by stage' })).getAllByRole('listitem');
    expect(rows).toHaveLength(8);
    expect(rows[0]).toHaveTextContent('Signed up0 reached (0%) · 0 here now');
  });

  it('says so when the database couldn’t give it', () => {
    render(<BrandFunnelCard funnel={null} />);
    expect(screen.getByRole('alert')).toHaveTextContent('Couldn’t load the brand funnel.');
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
  });
});
