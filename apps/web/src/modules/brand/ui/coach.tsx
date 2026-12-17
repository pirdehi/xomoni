'use client';
// One chat with Xomoni (#748; the brand coach's conversation, #546), inside the agent's window (`xomoni.tsx`): its
// messages oldest first, and the question box. Each question is sent as typed, in this chat (or as the first of a new
// one), and its answer arrives in a polite live region, with the focus back in the question box. A question outside the
// brand domain gets the fixed refusal, and a clinical one the safe fallback, both shown calmly, never the model's own
// words. Everything is plain text, as React text, never HTML. The brand AI's failures are calm messages with *Try
// again*, the question kept; once today's questions are used, the window says to come back tomorrow.
import {
  Button,
  Field,
  MessageBar,
  MessageBarBody,
  Spinner,
  Textarea,
  makeStyles,
  mergeClasses,
  tokens,
} from '@fluentui/react-components';
import { Info16Regular, Send20Regular } from '@fluentui/react-icons';
import { type KeyboardEvent, type SyntheticEvent, useEffect, useRef, useState, useTransition } from 'react';
import { TextLink } from '@/shared/ui/links';
import {
  COACH_LIMITS,
  COACH_PROBLEM_MESSAGES,
  type CoachEntry,
  type CoachNextStep,
  checkQuestion,
  coachProblemMessage,
} from '../domain/coach';
import type { CoachChat } from '../domain/coach-chats';
import type { BrandProblem } from '../domain/problems';
import { charCount } from '../domain/text';
import { type CoachActionState, askXomoni } from '../server/actions';

/** One question answered, as the action hands it back: its chat, the question and the answer, the questions left. */
type CoachExchange = NonNullable<CoachActionState['exchange']>;
import { callAction } from './action-call';
import { useBrandStyles } from './brand-page';
import {
  COACH_BOUNDARY,
  COACH_EMPTY,
  COACH_KEYS_HINT,
  COACH_LEAD,
  COACH_STARTERS,
  COACH_THINKING,
  REFUSAL_TAG,
  SAFETY_TAG,
  coachNextStepCopy,
  questionsLeftText,
} from './coach-content';
import { ProblemBar } from './interview';

const useCoachStyles = makeStyles({
  body: { display: 'flex', flexDirection: 'column', minHeight: 0, flexGrow: 1 },
  scroll: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalM,
    flexGrow: 1,
    minHeight: 0,
    overflowY: 'auto',
    padding: tokens.spacingHorizontalL,
  },
  log: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalM,
    margin: 0,
    padding: 0,
    listStyleType: 'none',
  },
  entry: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalXS,
    maxWidth: '88%',
    padding: `${tokens.spacingVerticalS} ${tokens.spacingHorizontalM}`,
    borderRadius: '4px',
    minWidth: 0,
  },
  question: {
    alignSelf: 'flex-end',
    backgroundColor: tokens.colorBrandBackground2,
    color: tokens.colorNeutralForeground1,
  },
  answer: {
    alignSelf: 'flex-start',
    backgroundColor: tokens.colorNeutralBackground3,
    color: tokens.colorNeutralForeground1,
  },
  guarded: {
    alignSelf: 'flex-start',
    backgroundColor: tokens.colorNeutralBackground2,
    border: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
    color: tokens.colorNeutralForeground2,
  },
  who: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalXS,
    margin: 0,
    fontSize: tokens.fontSizeBase200,
    fontWeight: tokens.fontWeightSemibold,
    color: tokens.colorNeutralForeground3,
  },
  text: { margin: 0, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' },
  starters: { display: 'flex', flexWrap: 'wrap', gap: tokens.spacingHorizontalS, margin: 0, padding: 0 },
  starter: { listStyleType: 'none' },
  composer: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalS,
    padding: `${tokens.spacingVerticalM} ${tokens.spacingHorizontalL}`,
    borderTop: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
  },
  row: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: tokens.spacingHorizontalM },
  boundary: { margin: 0, color: tokens.colorNeutralForeground3, fontSize: tokens.fontSizeBase100 },
});

/** Who wrote an entry, and its tag when it is the refusal or the safe fallback. */
const WHO: Readonly<Record<CoachEntry['kind'], { readonly name: string; readonly tag: string | null }>> = {
  question: { name: 'You', tag: null },
  answer: { name: 'Xomoni', tag: null },
  refusal: { name: 'Xomoni', tag: REFUSAL_TAG },
  safety: { name: 'Xomoni', tag: SAFETY_TAG },
};

/** One message of the chat, as plain text. */
function Entry({ entry }: { entry: CoachEntry }) {
  const c = useCoachStyles();
  const who = WHO[entry.kind];
  const look = entry.kind === 'question' ? c.question : entry.kind === 'answer' ? c.answer : c.guarded;
  return (
    <li className={mergeClasses(c.entry, look)} data-kind={entry.kind}>
      <p className={c.who}>
        {who.tag && <Info16Regular aria-hidden />}
        {who.tag ? `${who.name} · ${who.tag}` : who.name}
      </p>
      <p className={c.text} dir="auto">
        {entry.text}
      </p>
    </li>
  );
}

/** Before the first question: who the agent is, and the starter questions, each put in the input when picked. */
function Starters({ disabled, onPick }: { disabled: boolean; onPick: (question: string) => void }) {
  const s = useBrandStyles();
  const c = useCoachStyles();
  return (
    <>
      <p className={s.text}>{COACH_LEAD}</p>
      <p className={s.muted}>{COACH_EMPTY}</p>
      <ul className={c.starters} aria-label="Starter questions">
        {COACH_STARTERS.map((starter) => (
          <li key={starter} className={c.starter}>
            <Button size="small" disabled={disabled} onClick={() => onPick(starter)}>
              {starter}
            </Button>
          </li>
        ))}
      </ul>
    </>
  );
}

/** A refusal the window shows, with what to do next. */
interface Problem {
  readonly message: string;
  readonly problem?: BrandProblem;
}

/**
 * One chat: `chat` (null for a new one, which its first question starts), its `entries`, and the question box with its
 * counter and the questions left today. `onAsked` gets each exchange answered, with the chat it is in, so the window
 * keeps its history and this chat's messages; the chat's own messages are the agent's memory on the server.
 */
export function XomoniConversation({
  chat,
  entries,
  questionsLeft: left,
  nextStep,
  testSet = 'four',
  onAsked,
  onSpent,
}: {
  chat: CoachChat | null;
  entries: readonly CoachEntry[];
  /** How many questions are left today, kept by the window across its chats; null when that can't be told. */
  questionsLeft: number | null;
  nextStep: CoachNextStep;
  /** Which tests the journey is on (#680): the tests' step leads to the five's page while it is `five`. */
  testSet?: 'four' | 'five';
  /** Each exchange answered, with its chat and the questions left after it. */
  onAsked: (exchange: CoachExchange) => void;
  /** Today's questions are used: the window says so in every chat. */
  onSpent: () => void;
}) {
  const s = useBrandStyles();
  const c = useCoachStyles();
  const [draft, setDraft] = useState('');
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [announcement, setAnnouncement] = useState('');
  const [pending, startTransition] = useTransition();
  const input = useRef<HTMLTextAreaElement>(null);
  const lastEntry = useRef<HTMLDivElement>(null);

  // The latest message is brought into view as a chat opens and as each exchange arrives.
  useEffect(() => {
    lastEntry.current?.scrollIntoView({ block: 'nearest' });
  }, [entries.length, chat?.id]);
  // The question box is where the person goes on: focused as a chat opens.
  useEffect(() => {
    input.current?.focus();
  }, [chat?.id]);

  const spent = left === 0;
  const length = charCount(draft);
  const tooLong = length > COACH_LIMITS.questionChars;
  const step = entries.length === 0 ? coachNextStepCopy(nextStep, testSet) : null;

  const ask = (question: string) => {
    const check = checkQuestion(question);
    if (!check.ok) {
      setFieldError(coachProblemMessage(check.problem === 'too_long' ? 'too_large' : 'blank_answer'));
      input.current?.focus();
      return;
    }
    setFieldError(null);
    setProblem(null);
    setAnnouncement('');
    startTransition(async () => {
      const result: CoachActionState = await callAction(() => askXomoni(check.text, chat?.id ?? null));
      const exchange = result.exchange;
      // What the answer changes joins the transition (React draws state set after an await at once otherwise), so it is
      // drawn in the same frame as the spinner going: never "thinking" beside the answer or the day's end.
      startTransition(() => {
        if (exchange) {
          onAsked(exchange);
          setDraft('');
          setAnnouncement(`Xomoni answered: ${exchange.answer.text}`);
        } else if (result.problem === 'ai_tomorrow') {
          onSpent();
        } else {
          setProblem({ message: result.error ?? coachProblemMessage('failed'), problem: result.problem });
        }
      });
      input.current?.focus();
    });
  };

  const submit = (event: SyntheticEvent) => {
    event.preventDefault();
    if (!pending && !spent) ask(draft);
  };

  // Enter asks, as in any chat; Shift+Enter is a new line, and Enter while an input method composes a word does nothing.
  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    if (!pending && !spent) ask(draft);
  };

  const pick = (starter: string) => {
    setDraft(starter);
    setFieldError(null);
    input.current?.focus();
  };

  return (
    <div className={c.body}>
      <div className={c.scroll}>
        {step && (
          <MessageBar intent="info">
            <MessageBarBody>
              {step.text} <TextLink href={step.href}>{step.link}</TextLink>
            </MessageBarBody>
          </MessageBar>
        )}
        {entries.length === 0 ? (
          <Starters disabled={pending || spent} onPick={pick} />
        ) : (
          <ol className={c.log} aria-label={chat ? `Messages of ${chat.title}` : 'Messages'}>
            {entries.map((entry) => (
              <Entry key={entry.id} entry={entry} />
            ))}
          </ol>
        )}
        {pending && (
          <div role="status">
            <Spinner size="small" labelPosition="after" label={COACH_THINKING} />
          </div>
        )}
        {problem && !pending && <ProblemBar problem={problem} onRetry={() => ask(draft)} />}
        {spent && (
          <MessageBar intent="info" role="status">
            <MessageBarBody>{COACH_PROBLEM_MESSAGES.ai_tomorrow}</MessageBarBody>
          </MessageBar>
        )}
        <div ref={lastEntry} />
      </div>

      {/* The latest answer, read out once it arrives; the chat above isn't read again. */}
      <div aria-live="polite" aria-atomic="true" className={s.visuallyHidden} data-testid="coach-announcer">
        {announcement}
      </div>

      <form className={c.composer} onSubmit={submit} noValidate>
        <Field
          label="Your question"
          hint={`${length.toLocaleString('en')} of ${COACH_LIMITS.questionChars.toLocaleString('en')} characters. ${COACH_KEYS_HINT}`}
          validationState={fieldError || tooLong ? 'error' : 'none'}
          validationMessage={fieldError ?? (tooLong ? coachProblemMessage('too_large') : undefined)}
        >
          <Textarea
            ref={input}
            value={draft}
            rows={2}
            resize="vertical"
            dir="auto"
            readOnly={pending}
            disabled={spent}
            onKeyDown={onKeyDown}
            onChange={(_, data) => {
              setDraft(data.value);
              if (fieldError) setFieldError(null);
            }}
          />
        </Field>
        <div className={c.row}>
          {left !== null ? <p className={s.muted}>{questionsLeftText(left)}</p> : <span />}
          <Button
            type="submit"
            appearance="primary"
            icon={<Send20Regular />}
            disabledFocusable={pending || spent || tooLong}
          >
            {pending ? 'Asking…' : 'Ask'}
          </Button>
        </div>
        <p className={c.boundary}>{COACH_BOUNDARY}</p>
      </form>
    </div>
  );
}
