'use client';

import {
  Button,
  MessageBar,
  MessageBarBody,
  Spinner,
  makeStyles,
  tokens,
  typographyStyles,
} from '@fluentui/react-components';
import { EyeOff16Regular, Eye16Regular } from '@fluentui/react-icons';
import { useId, useRef, useState, useTransition } from 'react';
import { humanize } from '../domain/brand';
import { WITHHELD_WORDS, answerText, type TestAnswers } from '../domain/brand-journey';
import { ADMIN_PROBLEM_MESSAGES } from '../domain/problems';
import { showTestAnswers } from '../server/actions';

const useStyles = makeStyles({
  stack: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalS, minWidth: 0 },
  bar: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: tokens.spacingHorizontalS },
  note: { ...typographyStyles.caption1, margin: 0, color: tokens.colorNeutralForeground3 },
  scroller: {
    overflowX: 'auto',
    maxHeight: '420px',
    overflowY: 'auto',
    ':focus-visible': { outline: `${tokens.strokeWidthThick} solid ${tokens.colorStrokeFocus2}` },
  },
  table: {
    width: '100%',
    borderCollapse: 'collapse',
    ...typographyStyles.body1,
    '& th, & td': {
      textAlign: 'start',
      verticalAlign: 'top',
      padding: `${tokens.spacingVerticalXS} ${tokens.spacingHorizontalS}`,
      borderBottom: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
    },
    '& th': { color: tokens.colorNeutralForeground2, fontWeight: tokens.fontWeightSemibold },
  },
  question: { minWidth: '200px', overflowWrap: 'anywhere' },
  answer: { whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', minWidth: '120px' },
});

/**
 * A test's answers, only when the super-admin asks (#545): *Show answers* calls `showTestAnswers`, which the database
 * answers one test at a time and logs. Once shown they stay in the page: hiding and showing them again asks nothing
 * more. A failure says so, with *Try again*.
 */
export function TestAnswersToggle({
  userId,
  sessionId,
  testName,
  answerCount,
}: {
  userId: string;
  sessionId: string;
  /** The test's name, for the button's and the table's accessible names. */
  testName: string;
  /** How many answers the test has, from the journey: none means nothing to ask for. */
  answerCount: number;
}) {
  const s = useStyles();
  const [pending, startTransition] = useTransition();
  const [answers, setAnswers] = useState<TestAnswers | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const regionId = useId();
  // Set when answers come in: the region takes the focus once it is drawn, where the keyboard asked for it.
  const focusOnShow = useRef(false);

  if (answerCount === 0) return <p className={s.note}>No answer yet.</p>;

  function load() {
    setError(null);
    startTransition(async () => {
      try {
        const state = await showTestAnswers(userId, sessionId);
        if (state.answers) {
          focusOnShow.current = true;
          setAnswers(state.answers);
          setOpen(true);
        } else setError(state.error ?? ADMIN_PROBLEM_MESSAGES.failed);
      } catch {
        setError('Couldn’t load the answers. Check the connection and try again.');
      }
    });
  }

  function toggle() {
    if (open) setOpen(false);
    else if (answers) setOpen(true);
    else load();
  }

  const label = `${testName}: answers`;
  return (
    <div className={s.stack}>
      <div className={s.bar}>
        <Button
          size="small"
          icon={pending ? <Spinner size="extra-tiny" /> : open ? <EyeOff16Regular /> : <Eye16Regular />}
          disabled={pending}
          aria-expanded={open}
          aria-controls={open ? regionId : undefined}
          // The visible words start the name (WCAG 2.5.3), the test's name follows.
          aria-label={pending ? undefined : open ? `Hide answers to ${testName}` : `Show answers to ${testName}`}
          onClick={toggle}
        >
          {pending ? 'Loading answers…' : open ? 'Hide answers' : 'Show answers'}
        </Button>
        {!open && !answers && <span className={s.note}>Shown only when asked; each look is in the audit log.</span>}
      </div>
      {error && (
        <MessageBar intent="error" role="alert">
          <MessageBarBody>
            {error}{' '}
            <Button size="small" appearance="transparent" onClick={load} disabled={pending}>
              Try again
            </Button>
          </MessageBarBody>
        </MessageBar>
      )}
      {open && answers && (
        <div
          id={regionId}
          ref={(element) => {
            if (element && focusOnShow.current) {
              focusOnShow.current = false;
              element.focus();
            }
          }}
          className={s.scroller}
          role="region"
          aria-label={label}
          tabIndex={-1}
        >
          {answers.level && (
            <p className={s.note}>
              The five tests show no mood, no private writing and nothing inside an opt-in section here: those stay the
              person’s.
            </p>
          )}
          {answers.answers.length === 0 ? (
            <p className={s.note}>No answer yet.</p>
          ) : (
            <table className={s.table}>
              <thead>
                <tr>
                  <th scope="col">#</th>
                  <th scope="col">Question</th>
                  <th scope="col">Answer</th>
                  {answers.kind === 'likert' && <th scope="col">Scores</th>}
                </tr>
              </thead>
              <tbody>
                {answers.answers.map((answer, i) => (
                  <tr key={`${answer.itemKey}-${i}`}>
                    <td>{i + 1}</td>
                    <td className={s.question} dir="auto">
                      {answer.text ?? `Question ${answer.itemKey} (no longer in the test)`}
                    </td>
                    <td className={s.answer} dir="auto">
                      {answer.withheld ? <em>{WITHHELD_WORDS[answer.withheld]}</em> : answerText(answer.value)}
                    </td>
                    {answers.kind === 'likert' && (
                      <td>
                        {answer.dimension ? humanize(answer.dimension) : '—'}
                        {answer.reverse ? ' (reversed)' : ''}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
    </div>
  );
}
