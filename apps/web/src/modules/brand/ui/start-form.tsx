'use client';
// /brand/start (#541): the person's goal, role and career stage, that they are 18 or over, and their consent, with a
// summary of what is stored, who can see it, the AI processor, and deleting and downloading it (ADR-0050, ADR-0052).
// Checked here first, so a wrong field says so at once; the server checks it all again and records the consent's
// version.
import {
  Button,
  Checkbox,
  Field,
  Input,
  MessageBar,
  MessageBarBody,
  Radio,
  RadioGroup,
  Textarea,
} from '@fluentui/react-components';
import { type SubmitEvent, useState, useTransition } from 'react';
import { TextLink } from '@/shared/ui/links';
import { BRAND_ROUTES } from '../domain/routes';
import { type BrandProfile, CAREER_STAGES, GOAL_MAX, ROLE_MAX, type StartField, readStart } from '../domain/start';
import { type StartFormState, startBrand } from '../server/actions';
import { useBrandStyles } from './brand-page';
import { ALREADY_STARTED, CONSENT_POINTS, START_LEAD, START_LEAD_V2 } from './content';

/** The fields' messages, by field, for Fluent's `Field`. */
const validation = (message: string | undefined) =>
  message ? { validationMessage: message, validationState: 'error' as const } : {};

/**
 * The start form, filled in with what `profile` already holds. `started` says the person already agreed to the consent
 * shown now: they may change their answers, or go on to their tests. `fiveTests` says the five tests are on (#617), so
 * the lead announces them rather than the four, and *Go to your tests* leads to them (#680).
 */
export function StartForm({
  profile,
  started,
  fiveTests = false,
}: {
  profile: BrandProfile | null;
  started: boolean;
  fiveTests?: boolean;
}) {
  const s = useBrandStyles();
  const [state, setState] = useState<StartFormState>({});
  const [pending, startTransition] = useTransition();

  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const check = readStart(Object.fromEntries(form.entries()));
    if (!check.ok) {
      setState({ fields: check.fields });
      return;
    }
    setState({});
    startTransition(async () => {
      setState(await startBrand({}, form));
    });
  }

  const wrong = (field: StartField) => state.fields?.[field];

  return (
    <>
      <h1 className={s.title}>Start your brand book</h1>
      <p className={s.lead}>{fiveTests ? START_LEAD_V2 : START_LEAD}</p>
      {started && (
        // Multiline from the server on: an automatic layout wraps only once the page runs, widening a phone's page (#575).
        <MessageBar intent="info" layout="multiline">
          <MessageBarBody>
            {ALREADY_STARTED}{' '}
            <TextLink href={fiveTests ? BRAND_ROUTES.testsV2 : BRAND_ROUTES.tests}>Go to your tests</TextLink>
          </MessageBarBody>
        </MessageBar>
      )}
      <form className={s.stack} onSubmit={submit} noValidate aria-label="Start your brand book">
        <Field
          label="What do you want your brand to do for you?"
          hint="For example: be known as the person to ask about product design in fintech."
          required
          {...validation(wrong('goal'))}
        >
          <Textarea name="goal" maxLength={GOAL_MAX} defaultValue={profile?.goal ?? ''} resize="vertical" />
        </Field>
        <Field label="Your role" hint="What you do, in your own words." required {...validation(wrong('role'))}>
          <Input name="role" maxLength={ROLE_MAX} defaultValue={profile?.role ?? ''} />
        </Field>
        <Field label="Where are you in your career?" required {...validation(wrong('careerStage'))}>
          <RadioGroup name="careerStage" defaultValue={profile?.careerStage ?? undefined}>
            {CAREER_STAGES.map((stage) => (
              <Radio key={stage} value={stage} label={stage} />
            ))}
          </RadioGroup>
        </Field>

        <section className={s.card} aria-labelledby="brand-consent">
          <h2 id="brand-consent" className={s.subtitle}>
            How your brand data is used
          </h2>
          <ul className={s.list}>
            {CONSENT_POINTS.map((point) => (
              <li key={point}>{point}</li>
            ))}
          </ul>
          <p className={s.text}>
            <TextLink href={BRAND_ROUTES.privacy}>Read the brand book section of the privacy policy</TextLink>
          </p>
          <Field {...validation(wrong('adult'))}>
            <Checkbox name="adult" label="I am 18 or over." />
          </Field>
          <Field {...validation(wrong('consent'))}>
            <Checkbox name="consent" label="I agree to how my brand data is used, as set out above." />
          </Field>
        </section>

        {state.error && (
          <MessageBar intent="error" role="alert">
            <MessageBarBody>{state.error}</MessageBarBody>
          </MessageBar>
        )}
        <div className={s.row}>
          <Button type="submit" appearance="primary" disabled={pending}>
            {pending ? 'Saving…' : 'Agree and continue'}
          </Button>
        </div>
      </form>
    </>
  );
}
