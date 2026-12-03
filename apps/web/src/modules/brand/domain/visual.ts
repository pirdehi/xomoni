// The visual identity a brand book settles (#566): its palette (the visual section's colour swatches) and its two
// fonts (the typography block), found in a section's blocks, and the brief the brand AI's visual section must meet:
// one palette of four to six colours and one typography block. The brief is checked only on what the brand AI writes
// (the gateway, `modules/brand-ai`); a person editing their book may change or remove either. Pure.
import type { Block, BookSection } from './blocks';
import type { BrandFontName } from './fonts';

/** The palette's size the brand AI is asked for: four to six colours. */
export const PALETTE_SIZE = { min: 4, max: 6 } as const;

/** A swatches block. */
export type SwatchesBlock = Extract<Block, { type: 'swatches' }>;

/** A typography block. */
export type TypographyBlock = Extract<Block, { type: 'typography' }>;

/** A brand's visual identity as its book holds it: the first palette and the first font pair; null for one it lacks. */
export interface VisualIdentity {
  readonly palette: SwatchesBlock['items'] | null;
  readonly fonts: { readonly heading: BrandFontName; readonly body: BrandFontName } | null;
}

/** The first palette and the first font pair among `blocks`. */
export function visualIdentityOf(blocks: readonly Block[]): VisualIdentity {
  const swatches = blocks.find((block): block is SwatchesBlock => block.type === 'swatches');
  const typography = blocks.find((block): block is TypographyBlock => block.type === 'typography');
  return {
    palette: swatches ? swatches.items : null,
    fonts: typography ? { heading: typography.heading.font, body: typography.body.font } : null,
  };
}

/**
 * What the brand AI's section misses of its brief, one line each; empty when it meets it. Only the visual section has
 * one: exactly one swatches block of four to six colours, and exactly one typography block.
 */
export function sectionBriefProblems(section: BookSection): string[] {
  if (section.key !== 'visual') return [];
  const problems: string[] = [];
  const swatches = section.blocks.filter((block) => block.type === 'swatches');
  const typography = section.blocks.filter((block) => block.type === 'typography');
  const [palette] = swatches;
  if (swatches.length !== 1 || palette?.type !== 'swatches')
    problems.push('blocks: The visual section has exactly one swatches block.');
  else {
    const count = palette.items.length;
    if (count < PALETTE_SIZE.min || count > PALETTE_SIZE.max)
      problems.push(
        `blocks: The palette has ${String(PALETTE_SIZE.min)} to ${String(PALETTE_SIZE.max)} colours, not ${String(count)}.`,
      );
  }
  if (typography.length !== 1)
    problems.push('blocks: The visual section has exactly one typography block, a heading font and a body font.');
  return problems;
}
