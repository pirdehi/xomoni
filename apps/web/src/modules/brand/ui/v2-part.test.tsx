// @vitest-environment happy-dom
import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderPart, sampleByKey } from '@test/v2-parts';
import { SimplePartView } from './v2-part';

describe('SimplePartView (#617)', () => {
  it('draws each kind with its own controls', () => {
    const cases = [
      [sampleByKey('likert', 'values'), 'radiogroup'],
      [sampleByKey('choice', 'words'), 'checkbox'],
      [sampleByKey('forced-choice', 'most-least'), 'table'],
      [sampleByKey('cards', 'value-cards'), 'radiogroup'],
      [sampleByKey('sliders', 'lifestyle'), 'slider'],
      [sampleByKey('written', 'why'), 'textbox'],
    ] as const;
    for (const [part, role] of cases) {
      const { unmount } = renderPart(SimplePartView, part, { level: 'advanced' });
      expect(screen.getAllByRole(role).length).toBeGreaterThan(0);
      unmount();
    }
  });

  it('shows only the questions of a page of a big part, numbered on from the page before', () => {
    renderPart(SimplePartView, sampleByKey('likert', 'values'), { level: 'advanced', range: { from: 2, to: 4 } });
    const groups = screen.getAllByRole('radiogroup');
    expect(groups).toHaveLength(2);
    expect(groups[0]).toHaveAccessibleName(/^3\. /);
    expect(groups[1]).toHaveAccessibleName(/^4\. /);
  });
});
