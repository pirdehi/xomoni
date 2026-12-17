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
  it('leads Discovery to the five tests while the server says BRAND_TESTS_V2 is on', () => {
    render(
      <BrandMenuProvider switches={{ testsV2: true }}>
        <Places />
      </BrandMenuProvider>,
    );
    expect(screen.getByText('Discovery /brand/tests/v2')).toBeInTheDocument();
    expect(screen.getByText('bar /brand /brand/book /brand/tests/v2 /brand/analyses')).toBeInTheDocument();
  });

  it('leads Discovery to the four tests while it is off', () => {
    render(
      <BrandMenuProvider switches={{ testsV2: false }}>
        <Places />
      </BrandMenuProvider>,
    );
    expect(screen.getByText('Discovery /brand/tests')).toBeInTheDocument();
  });

  it('assumes every switch off without a provider, so it never leads to a page they hide', () => {
    render(<Places />);
    expect(screen.getByText('Discovery /brand/tests')).toBeInTheDocument();
    expect(screen.getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      'Journey /brand',
      'Brand Book /brand/book',
      'Discovery /brand/tests',
      'Analysis /brand/analyses',
      'Calendar /brand/calendar',
      'Content /brand/content',
      'Cloud /brand/cloud',
      'bar /brand /brand/book /brand/tests /brand/analyses',
    ]);
  });
});
