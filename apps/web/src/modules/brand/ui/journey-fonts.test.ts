import { describe, expect, it } from 'vitest';
import { JOURNEY_FONT_CLASSES } from './journey-fonts';

describe('the journey map’s lettering (#736)', () => {
  it('declares IM Fell English and its small capitals as the CSS variables the map reads', () => {
    // The test stand-in for `next/font` names each family's variable class after it.
    expect(JOURNEY_FONT_CLASSES.split(' ')).toEqual([
      'font-im-fell-english-variable',
      'font-im-fell-english-sc-variable',
    ]);
  });
});
