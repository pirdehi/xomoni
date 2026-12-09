'use client';
// One simple part of the five tests (#617), drawn by its kind's component: Likert, choice, forced choice, cards,
// sliders or written prompts. A gated section draws its own parts with this too.
import type { PublicSimplePart } from '../domain/instrument-v2';
import { CardsPart } from './v2-cards';
import { ChoicePart } from './v2-choice';
import { ForcedChoicePart } from './v2-forced-choice';
import { LikertPart } from './v2-likert';
import type { V2PartProps } from './v2-shared';
import { SlidersPart } from './v2-sliders';
import { WrittenPart } from './v2-written';

/** A simple part, by its kind. */
export function SimplePartView(props: V2PartProps<PublicSimplePart>) {
  const { part } = props;
  switch (part.kind) {
    case 'likert':
      return <LikertPart {...props} part={part} />;
    case 'choice':
      return <ChoicePart {...props} part={part} />;
    case 'forced-choice':
      return <ForcedChoicePart {...props} part={part} />;
    case 'cards':
      return <CardsPart {...props} part={part} />;
    case 'sliders':
      return <SlidersPart {...props} part={part} />;
    case 'written':
      return <WrittenPart {...props} part={part} />;
  }
}
