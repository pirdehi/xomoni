// A harness for the five tests' part components (#617): a part of the sample test, rendered with its answers kept in
// state as the runner keeps them, every change recorded, so a test drives it by keyboard or pointer and reads both.
import { render } from '@testing-library/react';
import { type ReactElement, useState } from 'react';
import { vi } from 'vitest';
import type { AnswersV2, JsonValue, PartOf } from '@/modules/brand/domain/answers-v2';
import type { Level, PublicSimplePart } from '@/modules/brand/domain/instrument-v2';
import { SAMPLE_PUBLIC_TEST } from '@/modules/brand/domain/sample-test-v2';
import type { V2PartProps } from '@/modules/brand/ui/v2-shared';

/** The sample's simple part of `kind`. */
export function samplePart<K extends PublicSimplePart['kind']>(kind: K): PartOf<K> {
  const found = SAMPLE_PUBLIC_TEST.parts.find((p): p is PartOf<K> => p.kind === kind);
  if (!found) throw new Error(`the sample has no ${kind} part`);
  return found;
}

/** The sample's simple part `key`, of `kind`. */
export function sampleByKey<K extends PublicSimplePart['kind']>(kind: K, key: string): PartOf<K> {
  const found = SAMPLE_PUBLIC_TEST.parts.find((p): p is PartOf<K> => p.kind === kind && p.key === key);
  if (!found) throw new Error(`the sample has no ${kind} part ${key}`);
  return found;
}

/** Renders `Part` with `part`, its answers in state from `start`; returns the change spy and the latest answers. */
export function renderPart<P>(
  Part: (props: V2PartProps<P>) => ReactElement | null,
  part: P,
  {
    start = {},
    level = 'basic',
    problems = {},
    readOnly = false,
    range,
  }: {
    start?: AnswersV2;
    level?: Level;
    problems?: Record<string, string>;
    readOnly?: boolean;
    range?: { from: number; to: number };
  } = {},
) {
  const changes = vi.fn<(key: string, value: JsonValue | null, options?: { defer?: boolean }) => void>();
  const latest: { answers: AnswersV2 } = { answers: start };
  function Harness() {
    const [answers, setAnswers] = useState<AnswersV2>(start);
    latest.answers = answers;
    return (
      <Part
        part={part}
        level={level}
        answers={answers}
        problems={problems}
        readOnly={readOnly}
        {...(range ? { range } : {})}
        onAnswer={(key, value, options) => {
          changes(key, value, options);
          setAnswers((now) => {
            const { [key]: _old, ...rest } = now;
            return value === null ? rest : { ...rest, [key]: value };
          });
        }}
      />
    );
  }
  return { ...render(<Harness />), changes, latest };
}
