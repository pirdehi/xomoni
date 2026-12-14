// @vitest-environment happy-dom
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { BrandMenuProvider, useBrandPlaces } from './brand-menu';

/** Lists the places the menus would show, with where each leads. */
function Places() {
  const { guides, places, phoneBar } = useBrandPlaces();
  return (
    <ul>
      {[...guides, ...places].map((place) => (
        <li key={place.id}>{`${place.label} ${place.href ?? '-'}`}</li>
      ))}
      <li>{`bar ${phoneBar.map((place) => place.href ?? '-').join(' ')}`}</li>
    </ul>
  );
}

describe('the switches handed to My brand’s menus (#630)', () => {
  it('leads My Discovery to the five tests while the server says BRAND_TESTS_V2 is on', () => {
    render(
      <BrandMenuProvider switches={{ testsV2: true }}>
        <Places />
      </BrandMenuProvider>,
    );
    expect(screen.getByText('My Discovery /brand/tests/v2')).toBeInTheDocument();
    expect(screen.getByText('bar /brand /brand/book /brand/tests/v2 /brand/analyses')).toBeInTheDocument();
  });

  it('leads My Discovery to the four tests while it is off', () => {
    render(
      <BrandMenuProvider switches={{ testsV2: false }}>
        <Places />
      </BrandMenuProvider>,
    );
    expect(screen.getByText('My Discovery /brand/tests')).toBeInTheDocument();
  });

  it('assumes every switch off without a provider, so it never leads to a page they hide', () => {
    render(<Places />);
    expect(screen.getByText('My Discovery /brand/tests')).toBeInTheDocument();
    expect(screen.getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      'Roadmap /brand',
      'Brand coach /brand/coach',
      'My Brand Book /brand/book',
      'My Discovery /brand/tests',
      'My Analyses /brand/analyses',
      'My Calendar /brand/calendar',
      'My Content /brand/content',
      'My Cloud /brand/cloud',
      'bar /brand /brand/book /brand/tests /brand/analyses',
    ]);
  });
});
