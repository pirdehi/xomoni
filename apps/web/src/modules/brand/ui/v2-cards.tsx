'use client';
// A cards part of the five tests (#617): first each card is sorted into a pile, then the ones that matter most are
// ranked. Both work by keyboard and by touch with ordinary controls, never by dragging alone: a card's pile is a radio
// group (a full pile can't be chosen), and the ranking is a list with *Move up*, *Move down* and *Remove*, cards added
// from the ranked piles with *Add to your ranking*. Where the part asks, each ranked card takes a short note. A card
// moved out of the ranked piles leaves the ranking with its note.
import { Button, Field, Radio, RadioGroup, Textarea } from '@fluentui/react-components';
import { ArrowDown16Regular, ArrowUp16Regular, Dismiss16Regular } from '@fluentui/react-icons';
import { useId } from 'react';
import {
  type JsonValue,
  type PartOf,
  askedAt,
  notesAt,
  pileCapacity,
  rankCount,
  rankableCards,
} from '../domain/answers-v2';
import { Problem, type V2PartProps, useV2Styles } from './v2-shared';

type Cards = PartOf<'cards'>;

/** A ranking as stored: the cards in order and their notes. */
interface Ranking {
  readonly order: readonly string[];
  readonly notes: Readonly<Record<string, string>>;
}

/** The ranking from a stored answer. */
export function rankingOf(value: unknown): Ranking {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return { order: [], notes: {} };
  const record = value as Record<string, unknown>;
  const order = Array.isArray(record.order) ? record.order.filter((k): k is string => typeof k === 'string') : [];
  const notes: Record<string, string> = {};
  if (typeof record.notes === 'object' && record.notes !== null)
    for (const [key, note] of Object.entries(record.notes)) if (typeof note === 'string') notes[key] = note;
  return { order, notes };
}

/** A ranking to store, or null for an empty one; notes only for ranked cards, and only when there are any. */
export function rankingValue(ranking: Ranking): JsonValue | null {
  if (ranking.order.length === 0) return null;
  const notes = Object.fromEntries(Object.entries(ranking.notes).filter(([key]) => ranking.order.includes(key)));
  return Object.keys(notes).length > 0 ? { order: [...ranking.order], notes } : { order: [...ranking.order] };
}

/** The pile a card is in, from its stored answer; '' when not sorted. */
const pileOf = (value: unknown): string => (typeof value === 'string' ? value : '');

/** A cards part: the sort, then the ranking at the take's level. */
export function CardsPart(props: V2PartProps<Cards>) {
  const { part, level, answers, problems, onAnswer } = props;
  const s = useV2Styles();
  const rankTitleId = useId();
  const rankErrorId = useId();
  const disabled = props.readOnly === true;
  const cards = part.cards.filter((card) => askedAt(card.level, level));
  const ranking = rankingOf(answers[part.key]);
  const ranks = rankCount(part, level);
  const rankable = rankableCards(part, level, answers);
  const from = part.rank?.from ?? [];
  const pileName = (key: string) => part.piles.find((p) => p.key === key)?.label ?? key;
  const cardName = (key: string) => part.cards.find((c) => c.key === key)?.name ?? key;
  const inPile = (pile: string) => cards.filter((card) => answers[card.key] === pile).length;

  const saveRanking = (next: Ranking, defer = false) => onAnswer(part.key, rankingValue(next), { defer });
  const sort = (card: string, pile: string) => {
    onAnswer(card, pile);
    if (ranking.order.includes(card) && !from.includes(pile)) {
      const { [card]: _dropped, ...notes } = ranking.notes;
      saveRanking({ order: ranking.order.filter((k) => k !== card), notes });
    }
  };
  const move = (index: number, by: -1 | 1) => {
    const order = [...ranking.order];
    const [card] = order.splice(index, 1);
    if (card === undefined) return;
    order.splice(index + by, 0, card);
    saveRanking({ ...ranking, order });
  };
  const remove = (card: string) => {
    const { [card]: _dropped, ...notes } = ranking.notes;
    saveRanking({ order: ranking.order.filter((k) => k !== card), notes });
  };

  return (
    <div className={s.part}>
      <p className={s.hint}>
        Sorted {String(cards.filter((card) => typeof answers[card.key] === 'string').length)} of {String(cards.length)}{' '}
        cards.
      </p>
      {cards.map((card) => (
        <CardSort
          key={card.key}
          card={card}
          part={part}
          pile={pileOf(answers[card.key])}
          full={(pile) => {
            const capacity = pileCapacity(part, level, pile);
            return capacity !== null && answers[card.key] !== pile && inPile(pile) >= capacity;
          }}
          problem={problems[card.key]}
          disabled={disabled}
          onSort={(pile) => sort(card.key, pile)}
        />
      ))}

      {part.rank && ranks > 0 && (
        <section className={s.card} aria-labelledby={rankTitleId} data-question={part.key}>
          <h3 id={rankTitleId} className={s.text}>
            Rank your top {String(ranks)}
          </h3>
          <p className={s.hint}>
            From the cards in {from.map(pileName).join(' and ')}. {String(ranking.order.length)} of{' '}
            {String(Math.min(ranks, rankable.length))} ranked.
          </p>
          {rankable.length === 0 && <p className={s.hint}>Sort some cards into these piles first.</p>}
          {ranking.order.length > 0 && (
            <ol className={s.column} aria-live="polite">
              {ranking.order.map((card, index) => (
                <li key={card} className={s.column}>
                  <div className={s.row}>
                    <span className={s.text}>
                      {String(index + 1)}. {cardName(card)}
                    </span>
                    {!disabled && (
                      <>
                        <Button
                          size="small"
                          icon={<ArrowUp16Regular />}
                          disabled={index === 0}
                          aria-label={`Move ${cardName(card)} up`}
                          className={s.target}
                          onClick={() => move(index, -1)}
                        />
                        <Button
                          size="small"
                          icon={<ArrowDown16Regular />}
                          disabled={index === ranking.order.length - 1}
                          aria-label={`Move ${cardName(card)} down`}
                          className={s.target}
                          onClick={() => move(index, 1)}
                        />
                        <Button
                          size="small"
                          icon={<Dismiss16Regular />}
                          aria-label={`Remove ${cardName(card)} from your ranking`}
                          className={s.target}
                          onClick={() => remove(card)}
                        />
                      </>
                    )}
                  </div>
                  {part.note && notesAt(part, level) && (
                    <Field label={`${part.note.prompt} (${cardName(card)}, optional)`}>
                      <Textarea
                        value={ranking.notes[card] ?? ''}
                        maxLength={part.note.maxLength}
                        disabled={disabled}
                        onChange={(_, data) => {
                          const { [card]: _old, ...rest } = ranking.notes;
                          saveRanking(
                            { ...ranking, notes: data.value.trim() === '' ? rest : { ...rest, [card]: data.value } },
                            true,
                          );
                        }}
                      />
                    </Field>
                  )}
                </li>
              ))}
            </ol>
          )}
          {!disabled && (
            <div className={s.row}>
              {rankable
                .filter((card) => !ranking.order.includes(card))
                .map((card) => (
                  <Button
                    key={card}
                    className={s.target}
                    disabled={ranking.order.length >= ranks}
                    onClick={() => saveRanking({ ...ranking, order: [...ranking.order, card] })}
                  >
                    Add {cardName(card)} to your ranking
                  </Button>
                ))}
            </div>
          )}
          <Problem id={rankErrorId} message={problems[part.key]} />
        </section>
      )}
    </div>
  );
}

/** One card and its pile. */
function CardSort({
  card,
  part,
  pile,
  full,
  problem,
  disabled,
  onSort,
}: {
  card: Cards['cards'][number];
  part: Cards;
  pile: string;
  full: (pile: string) => boolean;
  problem: string | undefined;
  disabled: boolean;
  onSort: (pile: string) => void;
}) {
  const s = useV2Styles();
  const nameId = useId();
  const errorId = useId();
  return (
    <div className={s.question} data-question={card.key}>
      <p id={nameId} className={s.text}>
        {card.name}
      </p>
      {card.meaning && <p className={s.hint}>{card.meaning}</p>}
      <RadioGroup
        aria-labelledby={nameId}
        aria-describedby={problem ? errorId : undefined}
        layout="horizontal"
        value={pile}
        disabled={disabled}
        onChange={(_, data) => onSort(data.value)}
      >
        {part.piles.map((p) => (
          <Radio
            key={p.key}
            value={p.key}
            className={s.target}
            label={full(p.key) ? `${p.label} (full)` : p.label}
            disabled={full(p.key)}
          />
        ))}
      </RadioGroup>
      <Problem id={errorId} message={problem} />
    </div>
  );
}
