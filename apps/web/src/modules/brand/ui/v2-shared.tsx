'use client';
// What the five tests' part components share (#617): how an answer changes, a scale's points and their words, the
// questions one page of a big part shows, a question's problem under it, and the styles of a question. Plain text in
// and out, never HTML.
import { makeStyles, tokens } from '@fluentui/react-components';
import { type AnswersV2, type JsonValue, askedAt } from '../domain/answers-v2';
import type { Level, Scale } from '../domain/instrument-v2';

/** How an answer changes: the key, the new value (`null` clears it), and whether to wait for a pause in typing. */
export type V2AnswerChange = (key: string, value: JsonValue | null, options?: { readonly defer?: boolean }) => void;

/** What every part component is given. */
export interface V2PartProps<P> {
  readonly part: P;
  /** The level the take is at: only what it asks is shown. */
  readonly level: Level;
  readonly answers: AnswersV2;
  /** Answers the server refused, by key, with their messages. */
  readonly problems: Readonly<Record<string, string>>;
  readonly onAnswer: V2AnswerChange;
  /** A finished take: shown, not changed. */
  readonly readOnly?: boolean;
  /**
   * The questions of a big part this page shows, of those asked at the level: `from` up to (not including) `to`
   * (`domain/pages-v2.ts`). All of them when left out. Numbers go on from the page before.
   */
  readonly range?: { readonly from: number; readonly to: number };
}

/** The questions of `entries` asked at `level` that `range` shows, each with its number in the part (1-based). */
export function onThisPage<E extends { readonly level: Level }>(
  entries: readonly E[],
  level: Level,
  range: V2PartProps<unknown>['range'],
): { readonly entry: E; readonly number: number }[] {
  const asked = entries.filter((entry) => askedAt(entry.level, level));
  const from = range?.from ?? 0;
  return asked.slice(from, range?.to ?? asked.length).map((entry, index) => ({ entry, number: from + index + 1 }));
}

/** A scale's points, low to high. */
export function pointsOf(scale: Pick<Scale, 'min' | 'max'>): number[] {
  return Array.from({ length: scale.max - scale.min + 1 }, (_, i) => scale.min + i);
}

/** The words for one point: its label, its anchor's, or the number itself. */
export function pointLabel(scale: Pick<Scale, 'min' | 'labels' | 'anchors'>, point: number): string {
  const label = scale.labels?.[point - scale.min];
  if (label !== undefined) return label;
  return scale.anchors?.find((a) => a.point === point)?.label ?? String(point);
}

/** Whether a scale names every point (labels), rather than only some (anchors). */
export const labelsEveryPoint = (scale: Pick<Scale, 'labels'>) => scale.labels !== undefined;

/** The styles of a question in the five tests. */
export const useV2Styles = makeStyles({
  part: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalM },
  question: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalS,
    margin: 0,
    padding: `${tokens.spacingVerticalM} 0`,
    border: 0,
    borderBottom: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
    minWidth: 0,
  },
  legend: { padding: 0, color: tokens.colorNeutralForeground1, fontWeight: tokens.fontWeightSemibold },
  text: { margin: 0, color: tokens.colorNeutralForeground1, fontWeight: tokens.fontWeightSemibold },
  hint: { margin: 0, color: tokens.colorNeutralForeground3, fontSize: tokens.fontSizeBase200 },
  error: { margin: 0, color: tokens.colorStatusDangerForeground1, fontSize: tokens.fontSizeBase200 },
  scale: { display: 'grid', columnGap: tokens.spacingHorizontalXS, minWidth: 0 },
  point: { minWidth: 0, textAlign: 'center', overflowWrap: 'anywhere' },
  ends: {
    display: 'flex',
    justifyContent: 'space-between',
    gap: tokens.spacingHorizontalS,
    color: tokens.colorNeutralForeground3,
    fontSize: tokens.fontSizeBase200,
  },
  column: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalXS, minWidth: 0 },
  row: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: tokens.spacingHorizontalS },
  card: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalS,
    padding: tokens.spacingHorizontalL,
    border: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
    borderRadius: tokens.borderRadiusXLarge,
    backgroundColor: tokens.colorNeutralBackground2,
    minWidth: 0,
  },
  target: { minHeight: '44px' },
});

/** A question's problem, under it, named by `id` for its control's `aria-describedby`. */
export function Problem({ id, message }: { id: string; message: string | undefined }) {
  const s = useV2Styles();
  if (!message) return null;
  return (
    <p id={id} className={s.error} role="alert">
      {message}
    </p>
  );
}
