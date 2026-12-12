'use client';
// /brand/raters (#619, ADR-0061): the person's links for other people's view. Make 1 to 10 links at a time (three to
// start), each with the name the raters see and an optional label only the person sees, the labels cleared once made so
// a second click can't make the same links again; copy each link, or an invitation with it, once, since only a
// fingerprint is kept; see each link's state (waiting, answered, expired, closed), oldest first as the database lists
// them, and how many are in each, or what to do first before any link; revoke one not answered, after a confirmation;
// and copy a reminder for a link waiting a week or close to expiring; close the round after a confirmation (#637), which
// ends every link still waiting and puts the round's pooled view in the perception report once, with three answers or
// more. The page shows the current round: the open one, else the last closed. Never what anyone answered. One column,
// 44 px targets, on Fluent UI.
import {
  Badge,
  Button,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
  Field,
  Input,
  MessageBar,
  MessageBarBody,
  ProgressBar,
  Select,
  makeStyles,
  tokens,
} from '@fluentui/react-components';
import { useRouter } from 'next/navigation';
import { type SubmitEvent, useState, useTransition } from 'react';
import {
  type InviteField,
  type MadeLink,
  RATER_LIMITS,
  type RaterLink,
  type RaterLinkState,
  type RaterOverview,
  canCloseRound,
  invitationText,
  lastShownName,
  linkDay,
  linksLeft,
  needsReminder,
  raterLinkUrl,
  readInviteRequest,
  reminderText,
} from '../domain/raters';
import { type RaterLinksState, closeRaterRound, makeRaterLinks, revokeRaterLink } from '../server/actions';
import { callAction } from './action-call';
import { NonClinicalNote, useBrandStyles } from './brand-page';
import {
  CLOSED_RELEASED,
  CLOSED_TOO_FEW,
  COPY_NOW,
  EARLIER_SHOWN,
  NEW_ROUND,
  NOT_READY,
  NO_LINKS_LEFT,
  NO_LINKS_TITLE,
  NO_LINKS_YET,
  RATERS_LEAD,
  RATERS_TITLE,
  RATER_PROTECTIONS,
  READY_TO_CLOSE,
  UNDER_MINIMUM,
  closeRoundText,
} from './raters-content';

const useStyles = makeStyles({
  target: { minHeight: '44px' },
  links: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalM, margin: 0, padding: 0 },
  link: {
    listStyleType: 'none',
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalS,
    paddingBottom: tokens.spacingVerticalM,
    borderBottom: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
    minWidth: 0,
  },
  url: { width: '100%', minWidth: 0 },
  counts: { display: 'flex', flexWrap: 'wrap', gap: tokens.spacingHorizontalS, margin: 0, padding: 0 },
});

/** The badge of a link's state. */
const STATE_BADGE: Readonly<
  Record<RaterLinkState, { text: string; color: 'informative' | 'success' | 'warning' | 'subtle' }>
> = {
  waiting: { text: 'Waiting', color: 'informative' },
  answered: { text: 'Answered', color: 'success' },
  expired: { text: 'Expired', color: 'warning' },
  closed: { text: 'Closed', color: 'subtle' },
};

const validation = (message: string | undefined) =>
  message ? { validationMessage: message, validationState: 'error' as const } : {};

/** Copies `text`, saying whether it worked. */
function useCopy() {
  const [copied, setCopied] = useState<string | null>(null);
  async function copy(id: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(id);
    } catch {
      setCopied(`failed:${id}`);
    }
  }
  return { copied, copy };
}

/** The links just made, each with its whole address to copy, or an invitation with it. */
function MadeLinks({ made }: { made: readonly MadeLink[] }) {
  const s = useBrandStyles();
  const r = useStyles();
  const { copied, copy } = useCopy();
  const origin = typeof window === 'undefined' ? 'https://xomoni.com' : window.location.origin;
  return (
    <section className={s.card} aria-labelledby="rater-made">
      <h2 id="rater-made" className={s.subtitle}>
        Your new links
      </h2>
      <MessageBar intent="warning" layout="multiline">
        <MessageBarBody>{COPY_NOW}</MessageBarBody>
      </MessageBar>
      <ul className={r.links} aria-label="Your new links">
        {made.map((link, index) => {
          const url = raterLinkUrl(origin, link.token);
          const name = link.label ?? `Link ${String(index + 1)}`;
          return (
            <li key={link.id} className={r.link}>
              <Field label={`${name}: its address`}>
                <Input className={r.url} readOnly value={url} />
              </Field>
              <div className={s.row}>
                <Button className={r.target} appearance="primary" onClick={() => void copy(`link:${link.id}`, url)}>
                  Copy link<span className={s.visuallyHidden}> for {name}</span>
                </Button>
                <Button
                  className={r.target}
                  onClick={() => void copy(`invite:${link.id}`, invitationText(url, link.expiresAt))}
                >
                  Copy an invitation<span className={s.visuallyHidden}> for {name}</span>
                </Button>
              </div>
              <p className={s.muted} role="status">
                {copied === `link:${link.id}`
                  ? 'Link copied.'
                  : copied === `invite:${link.id}`
                    ? 'Invitation copied, with the link.'
                    : copied?.startsWith('failed:') && copied.endsWith(link.id)
                      ? 'Couldn’t copy. Select the address and copy it yourself.'
                      : `Works until ${linkDay(link.expiresAt)}.`}
              </p>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/**
 * The form that makes links: how many, the name raters see, and a label for each. Once links are made, the labels are
 * emptied (each batch's fields are new ones, keyed by `batch`) and the name kept, so a second click can't make the same
 * links again; the count stays, unless fewer links are left.
 */
function MakeLinks({ overview, onMade }: { overview: RaterOverview; onMade: (made: readonly MadeLink[]) => void }) {
  const s = useBrandStyles();
  const r = useStyles();
  const left = linksLeft(overview);
  const [chosen, setChosen] = useState(Math.min(RATER_LIMITS.suggested, Math.max(left, 1)));
  const count = Math.min(chosen, Math.max(left, 1));
  const [batch, setBatch] = useState(0);
  const [state, setState] = useState<RaterLinksState>({});
  const [pending, startTransition] = useTransition();

  if (!overview.formReady)
    return (
      <MessageBar intent="info" layout="multiline">
        <MessageBarBody>{NOT_READY}</MessageBarBody>
      </MessageBar>
    );
  if (left === 0)
    return (
      <MessageBar intent="info" layout="multiline">
        <MessageBarBody>{NO_LINKS_LEFT}</MessageBarBody>
      </MessageBar>
    );

  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const check = readInviteRequest(Object.fromEntries(form.entries()));
    if (!check.ok) {
      setState({ fields: check.fields });
      return;
    }
    setState({});
    startTransition(async () => {
      const outcome = await callAction(() => makeRaterLinks(form));
      if ('problem' in outcome) {
        setState({ error: 'Your links weren’t made: the connection failed. Try again.' });
        return;
      }
      setState(outcome);
      if (outcome.made) {
        setBatch((n) => n + 1);
        onMade(outcome.made);
      }
    });
  }

  const wrong = (field: InviteField) => state.fields?.[field];
  return (
    <form className={s.stack} onSubmit={submit} noValidate aria-label="Make links for your raters">
      {overview.round.status === 'closed' && <p className={s.text}>{NEW_ROUND}</p>}
      <Field label="How many links?" hint={`You can make ${String(left)} more now.`} {...validation(wrong('count'))}>
        <Select
          name="count"
          className={r.target}
          value={String(count)}
          onChange={(_, data) => setChosen(Number(data.value))}
        >
          {Array.from({ length: left }, (_, i) => i + 1).map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </Select>
      </Field>
      <Field
        label="Your name, as they know you"
        hint="What the form calls you. Nothing else of your account is shown to them."
        required
        {...validation(wrong('shownName'))}
      >
        <Input
          name="shownName"
          className={r.target}
          maxLength={RATER_LIMITS.nameLength}
          defaultValue={lastShownName(overview)}
        />
      </Field>
      {Array.from({ length: count }, (_, i) => (
        <Field
          key={`${String(batch)}-${String(i)}`}
          label={`Who is link ${String(i + 1)} for? (optional)`}
          hint={i === 0 ? 'Only you see this, to remember whom you sent it to.' : undefined}
          {...(i === 0 ? validation(wrong('labels')) : {})}
        >
          <Input name={`label-${String(i)}`} className={r.target} maxLength={RATER_LIMITS.nameLength} />
        </Field>
      ))}
      {state.error && (
        <MessageBar intent="error" role="alert" layout="multiline">
          <MessageBarBody>{state.error}</MessageBarBody>
        </MessageBar>
      )}
      <div className={s.row}>
        <Button type="submit" appearance="primary" className={r.target} disabled={pending}>
          {pending ? 'Making your links…' : count === 1 ? 'Make 1 link' : `Make ${String(count)} links`}
        </Button>
      </div>
    </form>
  );
}

/** One link in the list: its label, state, date, and what can be done with it. */
function LinkRow({ link, now, onRevoke }: { link: RaterLink; now: number; onRevoke: (link: RaterLink) => void }) {
  const s = useBrandStyles();
  const r = useStyles();
  const { copied, copy } = useCopy();
  const badge = STATE_BADGE[link.state];
  const name = link.label ?? `Link made on ${linkDay(link.createdAt)}`;
  const remind = needsReminder(link, now);
  return (
    <li className={r.link}>
      <div className={s.row}>
        <span className={s.text}>{name}</span>
        <Badge appearance="tint" color={badge.color}>
          {badge.text}
        </Badge>
      </div>
      <p className={s.muted}>
        {link.state === 'waiting'
          ? `Works until ${linkDay(link.expiresAt)}.`
          : link.state === 'expired'
            ? `Expired on ${linkDay(link.expiresAt)}.`
            : link.state === 'answered'
              ? 'Answered. What they said is pooled with the others.'
              : 'This link no longer takes answers.'}
      </p>
      {(link.state === 'waiting' || link.state === 'expired' || remind) && (
        <div className={s.row}>
          {remind && (
            <Button className={r.target} onClick={() => void copy(link.id, reminderText(link.expiresAt))}>
              Copy a reminder<span className={s.visuallyHidden}> for {name}</span>
            </Button>
          )}
          {(link.state === 'waiting' || link.state === 'expired') && (
            <Button className={r.target} appearance="subtle" onClick={() => onRevoke(link)}>
              Revoke<span className={s.visuallyHidden}> {name}</span>
            </Button>
          )}
        </div>
      )}
      {copied && (
        <p className={s.muted} role="status">
          {copied === link.id ? 'Reminder copied. Send it the way you sent the link.' : 'Couldn’t copy the reminder.'}
        </p>
      )}
    </li>
  );
}

/** The person's raters: where they are, the form to make links, the links just made, every link, and the rules. */
export function RatersPage({ overview, now }: { overview: RaterOverview; now: number }) {
  const s = useBrandStyles();
  const r = useStyles();
  const router = useRouter();
  const [made, setMade] = useState<readonly MadeLink[]>([]);
  const [revoking, setRevoking] = useState<RaterLink | null>(null);
  const [revokeError, setRevokeError] = useState<string | null>(null);
  const [closing, setClosing] = useState(false);
  const [closeError, setCloseError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const answered = overview.counts.answered;
  const none = overview.links.length === 0;
  const closed = overview.round.status === 'closed';

  function onMade(links: readonly MadeLink[]) {
    setMade(links);
    router.refresh();
  }

  function revoke() {
    const link = revoking;
    if (!link) return;
    setRevokeError(null);
    startTransition(async () => {
      const outcome = await callAction(() => revokeRaterLink(link.id));
      if ('problem' in outcome) {
        setRevokeError('The link wasn’t revoked: the connection failed. Try again.');
        return;
      }
      if (outcome.error) {
        setRevokeError(outcome.error);
        return;
      }
      setRevoking(null);
      router.refresh();
    });
  }

  function closeRound() {
    setCloseError(null);
    startTransition(async () => {
      const outcome = await callAction(() => closeRaterRound());
      if ('problem' in outcome) {
        setCloseError('The round wasn’t closed: the connection failed. Try again.');
        return;
      }
      if (outcome.error) {
        setCloseError(outcome.error);
        return;
      }
      setClosing(false);
      router.refresh();
    });
  }

  const enough = answered >= RATER_LIMITS.release;
  const heading = closed
    ? `Round closed: ${String(answered)} ${answered === 1 ? 'person' : 'people'} answered`
    : enough
      ? `${String(answered)} people answered`
      : `${String(Math.min(answered, RATER_LIMITS.release))} of ${String(RATER_LIMITS.release)} answers so far`;
  const status = closed
    ? overview.released
      ? CLOSED_RELEASED
      : CLOSED_TOO_FEW
    : enough
      ? READY_TO_CLOSE
      : UNDER_MINIMUM;

  return (
    <>
      <h1 className={s.title}>{RATERS_TITLE}</h1>
      <p className={s.lead}>{RATERS_LEAD}</p>

      {/* Before any link: what to do first, not a count of nothing. */}
      {none ? (
        <section className={s.card} aria-labelledby="rater-progress">
          <h2 id="rater-progress" className={s.subtitle}>
            {NO_LINKS_TITLE}
          </h2>
          <p className={s.text}>{NO_LINKS_YET}</p>
        </section>
      ) : (
        <section className={s.card} aria-labelledby="rater-progress">
          <h2 id="rater-progress" className={s.subtitle}>
            {heading}
          </h2>
          {closed && overview.round.closedAt && (
            <p className={s.muted}>{`Closed on ${linkDay(overview.round.closedAt)}.`}</p>
          )}
          <ProgressBar
            value={Math.min(answered / RATER_LIMITS.release, 1)}
            aria-label={`${String(answered)} of ${String(RATER_LIMITS.release)} answers needed`}
          />
          <p className={s.text}>{status}</p>
          {!closed && overview.released && <p className={s.muted}>{EARLIER_SHOWN}</p>}
          <ul className={r.counts} aria-label="Your links by state">
            {(['waiting', 'answered', 'expired', 'closed'] as const).map((state) => (
              <li key={state} style={{ listStyleType: 'none' }}>
                <Badge appearance="tint" color={STATE_BADGE[state].color}>
                  {`${STATE_BADGE[state].text}: ${String(overview.counts[state])}`}
                </Badge>
              </li>
            ))}
          </ul>
          {canCloseRound(overview) && (
            <div className={s.row}>
              <Button
                className={r.target}
                appearance={enough ? 'primary' : 'secondary'}
                onClick={() => {
                  setCloseError(null);
                  setClosing(true);
                }}
              >
                Close the round
              </Button>
            </div>
          )}
        </section>
      )}

      {made.length > 0 && <MadeLinks made={made} />}

      <section className={s.card} aria-labelledby="rater-make">
        <h2 id="rater-make" className={s.subtitle}>
          Make links
        </h2>
        <MakeLinks overview={overview} onMade={onMade} />
      </section>

      {!none && (
        <section className={s.card} aria-labelledby="rater-links">
          <h2 id="rater-links" className={s.subtitle}>
            Your links
          </h2>
          <p className={s.muted}>
            {closed
              ? 'The links of the round you closed, in the order you made them.'
              : 'In the order you made them, oldest first.'}
          </p>
          <ul className={r.links} aria-label="Your links">
            {overview.links.map((link) => (
              <LinkRow key={link.id} link={link} now={now} onRevoke={setRevoking} />
            ))}
          </ul>
        </section>
      )}

      <section className={s.card} aria-labelledby="rater-rules">
        <h2 id="rater-rules" className={s.subtitle}>
          How the people you invite are protected
        </h2>
        <ul className={s.list}>
          {RATER_PROTECTIONS.map((point) => (
            <li key={point}>{point}</li>
          ))}
        </ul>
      </section>
      <NonClinicalNote />

      <Dialog open={revoking !== null} onOpenChange={(_, data) => !data.open && setRevoking(null)}>
        <DialogSurface>
          <DialogBody>
            <DialogTitle>Revoke this link?</DialogTitle>
            <DialogContent>
              <p className={s.text}>
                {revoking?.label ? `The link for ${revoking.label}` : 'This link'} will stop working at once and never
                take an answer. This can’t be undone; you can make a new link.
              </p>
              {revokeError && (
                <MessageBar intent="error" role="alert" layout="multiline">
                  <MessageBarBody>{revokeError}</MessageBarBody>
                </MessageBar>
              )}
            </DialogContent>
            <DialogActions>
              <Button appearance="secondary" className={r.target} onClick={() => setRevoking(null)}>
                Keep it
              </Button>
              <Button appearance="primary" className={r.target} disabled={pending} onClick={revoke}>
                {pending ? 'Revoking…' : 'Revoke the link'}
              </Button>
            </DialogActions>
          </DialogBody>
        </DialogSurface>
      </Dialog>

      <Dialog open={closing} onOpenChange={(_, data) => !data.open && setClosing(false)}>
        <DialogSurface>
          <DialogBody>
            <DialogTitle>Close this round?</DialogTitle>
            <DialogContent>
              <p className={s.text}>{closeRoundText(answered)}</p>
              {closeError && (
                <MessageBar intent="error" role="alert" layout="multiline">
                  <MessageBarBody>{closeError}</MessageBarBody>
                </MessageBar>
              )}
            </DialogContent>
            <DialogActions>
              <Button appearance="secondary" className={r.target} onClick={() => setClosing(false)}>
                Keep it open
              </Button>
              <Button appearance="primary" className={r.target} disabled={pending} onClick={closeRound}>
                {pending ? 'Closing…' : 'Close the round'}
              </Button>
            </DialogActions>
          </DialogBody>
        </DialogSurface>
      </Dialog>
    </>
  );
}
