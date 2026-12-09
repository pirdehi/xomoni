// The pages of one of the five tests (#617): a take is answered a page at a time, a page per part, and a big part (120
// statements, say) over several pages of about the same size, so no page is a wall of questions. Where a key is, so a
// take opens on the page of the first question left, and a missing answer can be shown where it is asked. A question's
// words for a list of what is left to answer. Pure.
import { type GatedPart, type PartOf, askedAt, entriesOf, locateKey, partsAt } from './answers-v2';
import type { Level, PublicInstrumentV2, PublicSimplePart } from './instrument-v2';

/**
 * The most questions of a kind one page holds: a part with more is split over pages of about the same size. Cards (one
 * sort, then the ranking), choices and written prompts are never split; a gated section is one page.
 */
export const PER_PAGE: Readonly<Partial<Record<PublicSimplePart['kind'], number>>> = {
  likert: 25,
  'forced-choice': 6,
  sliders: 10,
};

/** One page of a take: a part, or the part's questions `from` up to (not including) `to`, of those asked. */
export interface TestPageV2 {
  readonly part: PublicSimplePart | GatedPart;
  /** The first of the part's questions asked at the level that this page shows (0-based). */
  readonly from: number;
  /** One past the last of them. */
  readonly to: number;
  /** Where the part is among the parts asked at the level (0-based), and how many parts there are. */
  readonly partIndex: number;
  readonly parts: number;
  /** Which of its part's pages this is (0-based), and how many its part has. */
  readonly page: number;
  readonly pages: number;
}

/**
 * `count` questions split into pages of at most `most`, about the same size, the earlier ones a question longer: 30
 * at 25 a page are two pages of 15, 120 are five of 24. Each page is `[from, to)`.
 */
export function splitEvenly(count: number, most: number): { from: number; to: number }[] {
  if (count <= 0) return [{ from: 0, to: 0 }];
  const pages = Math.ceil(count / Math.max(1, most));
  const size = Math.floor(count / pages);
  const longer = count % pages;
  const split: { from: number; to: number }[] = [];
  let from = 0;
  for (let page = 0; page < pages; page++) {
    const to = from + size + (page < longer ? 1 : 0);
    split.push({ from, to });
    from = to;
  }
  return split;
}

/** How many of a simple part's questions are asked at `level`. */
export function askedCount(part: PublicSimplePart, level: Level): number {
  return entriesOf(part).filter((entry) => askedAt(entry.level, level)).length;
}

/** The pages of `test` at `level`, in the order they are answered. */
export function pagesV2(test: PublicInstrumentV2, level: Level): TestPageV2[] {
  const parts = partsAt(test, level);
  return parts.flatMap(({ part }, partIndex): TestPageV2[] => {
    if (part.kind === 'gated') return [{ part, from: 0, to: 0, partIndex, parts: parts.length, page: 0, pages: 1 }];
    const most = PER_PAGE[part.kind];
    const count = askedCount(part, level);
    const split = most === undefined ? [{ from: 0, to: count }] : splitEvenly(count, most);
    return split.map(({ from, to }, page) => ({
      part,
      from,
      to,
      partIndex,
      parts: parts.length,
      page,
      pages: split.length,
    }));
  });
}

/**
 * The page `key` is asked on, among `pages` of `test` at `level`: a question's, a ranking's (its cards' page), or a
 * gated section's for its opt-in, its mood checks and everything inside it. With no key (everything answered), the
 * last page, where *Finish* is; a key not on any page, the first.
 */
export function pageOfKey(
  pages: readonly TestPageV2[],
  test: PublicInstrumentV2,
  level: Level,
  key: string | null,
): number {
  if (key === null) return Math.max(0, pages.length - 1);
  const found = locateKey(test, key);
  if (!found) return 0;
  const owner = found.role === 'item' || found.role === 'rank' ? (found.gated ?? found.part) : found.gated;
  const at = (() => {
    if (found.role !== 'item' || found.gated) return pages.findIndex((page) => page.part.key === owner.key);
    const index = entriesOf(found.part)
      .filter((entry) => askedAt(entry.level, level))
      .findIndex((entry) => entry.key === key);
    return pages.findIndex((page) => page.part.key === owner.key && index >= page.from && index < page.to);
  })();
  return Math.max(0, at);
}

/** At most `most` characters of `text`, cut at a word with an ellipsis. */
function shortened(text: string, most = 90): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  if (flat.length <= most) return flat;
  const cut = flat.slice(0, most);
  const space = cut.lastIndexOf(' ');
  return `${(space > most / 2 ? cut.slice(0, space) : cut).replace(/[\s,;:.…]+$/, '')}…`;
}

/** A slider's words: its two ends. */
const sliderWords = (item: PartOf<'sliders'>['items'][number]) => `${item.left.label} or ${item.right.label}`;

/**
 * The words that name `key`'s question in a list of what is left to answer: its text, shortened, a forced-choice
 * group by its number, a ranking and a gated section by what to do. Null for a key that isn't in the test.
 */
export function questionWords(test: PublicInstrumentV2, level: Level, key: string): string | null {
  const found = locateKey(test, key);
  if (!found) return null;
  switch (found.role) {
    case 'gate':
      return `Open or skip “${found.gated.title}”`;
    case 'mood-before':
    case 'mood-after':
      return shortened(found.gated.mood[found.role === 'mood-before' ? 'before' : 'after'].text);
    case 'rank':
      return `Rank your top cards${found.part.title ? ` in “${found.part.title}”` : ''}`;
    case 'item': {
      const { part } = found;
      const asked = entriesOf(part).filter((entry) => askedAt(entry.level, level));
      const number = asked.findIndex((entry) => entry.key === key) + 1;
      switch (part.kind) {
        case 'likert': {
          const item = part.items.find((candidate) => candidate.key === key);
          return item ? shortened(`${String(number)}. ${item.label ?? item.text}`) : null;
        }
        case 'forced-choice':
          return `Group ${String(number)}${part.title ? ` of “${part.title}”` : ''}`;
        case 'cards': {
          const card = part.cards.find((candidate) => candidate.key === key);
          return card ? `Card “${card.name}”` : null;
        }
        case 'sliders': {
          const item = part.items.find((candidate) => candidate.key === key);
          return item ? shortened(sliderWords(item)) : null;
        }
        case 'choice':
        case 'written': {
          const item = part.items.find((candidate) => candidate.key === key);
          return item ? shortened(item.text) : null;
        }
      }
    }
  }
}
