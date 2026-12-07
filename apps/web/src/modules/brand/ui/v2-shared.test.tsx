// @vitest-environment happy-dom
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Problem, labelsEveryPoint, pointLabel, pointsOf } from './v2-shared';

describe('the five tests’ shared pieces (#617)', () => {
  it('lists a scale’s points and names each from its labels or anchors', () => {
    expect(pointsOf({ min: -3, max: 3 })).toEqual([-3, -2, -1, 0, 1, 2, 3]);
    expect(pointLabel({ min: 1, labels: ['Low', 'Mid', 'High'] }, 2)).toBe('Mid');
    expect(pointLabel({ min: 1, anchors: [{ point: 1, label: 'Never' }] }, 1)).toBe('Never');
    expect(pointLabel({ min: 1, anchors: [{ point: 1, label: 'Never' }] }, 4)).toBe('4');
    expect(labelsEveryPoint({ labels: ['a'] })).toBe(true);
    expect(labelsEveryPoint({})).toBe(false);
  });

  it('says a problem as an alert, and nothing without one', () => {
    const { rerender } = render(<Problem id="p" message="Choose one." />);
    expect(screen.getByRole('alert')).toHaveTextContent('Choose one.');
    rerender(<Problem id="p" message={undefined} />);
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
