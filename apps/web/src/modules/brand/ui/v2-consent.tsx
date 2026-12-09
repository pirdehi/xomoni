'use client';
// The five tests' consent (#622, ADR-0063), on their overview before the person agreed to the current words: what the
// tests are and are not (18 or over, non-clinical, not for hiring), who reads the answers, the opt-in sections' own
// consent, and that withdrawing deletes the answers; then *I am 18 or over.* and the consent itself, each a box of its
// own. Checked here first, so a box left empty says so at once; the server checks both again and records the version.
import { Button, Checkbox, Field, MessageBar, MessageBarBody } from '@fluentui/react-components';
import { type SubmitEvent, useState, useTransition } from 'react';
import { TextLink } from '@/shared/ui/links';
import {
  CONSENT_V2_WORDS,
  type ConsentRecord,
  type TestsConsentState,
  activeConsent,
  hasCurrentConsentV2,
  readTestsConsent,
} from '../domain/consent-v2';
import { BRAND_ROUTES } from '../domain/routes';
import { agreeToTestsV2 } from '../server/actions';
import { callAction } from './action-call';
import { useBrandStyles } from './brand-page';
import { TestsV2Overview, type V2OverviewCard } from './v2-overview';

const validation = (message: string | undefined) =>
  message ? { validationMessage: message, validationState: 'error' as const } : {};

/**
 * The five tests' consent form. `renewal` says the person agreed to older words, which changed since; `agree` is the
 * Server Action, swapped in tests.
 */
export function TestsConsentForm({
  renewal = false,
  agree = agreeToTestsV2,
}: {
  renewal?: boolean;
  agree?: (state: TestsConsentState, form: FormData) => Promise<TestsConsentState>;
}) {
  const s = useBrandStyles();
  const words = CONSENT_V2_WORDS.tests;
  const [state, setState] = useState<TestsConsentState>({});
  const [pending, startTransition] = useTransition();

  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const check = readTestsConsent(Object.fromEntries(form.entries()));
    if (!check.ok) {
      setState({ fields: check.fields });
      return;
    }
    setState({});
    startTransition(async () => {
      setState(await callAction(() => agree({}, form)));
    });
  }

  return (
    <>
      <h1 className={s.title}>{words.title}</h1>
      <p className={s.lead}>{words.lead}</p>
      {renewal && (
        <MessageBar intent="info" layout="multiline">
          <MessageBarBody>{words.renewed}</MessageBarBody>
        </MessageBar>
      )}
      <form className={s.stack} onSubmit={submit} noValidate aria-label={words.title}>
        <section className={s.card} aria-labelledby="tests-consent">
          <h2 id="tests-consent" className={s.subtitle}>
            How the five tests use your answers
          </h2>
          <ul className={s.list}>
            {words.points.map((point) => (
              <li key={point}>{point}</li>
            ))}
          </ul>
          <p className={s.text}>
            <TextLink href={BRAND_ROUTES.privacy}>Read the brand book section of the privacy policy</TextLink>
          </p>
          <Field {...validation(state.fields?.adult)}>
            <Checkbox name="adult" label={words.adult} />
          </Field>
          <Field {...validation(state.fields?.agree)}>
            <Checkbox name="agree" label={words.agree} />
          </Field>
        </section>
        {state.error && (
          <MessageBar intent="error" role="alert">
            <MessageBarBody>{state.error}</MessageBarBody>
          </MessageBar>
        )}
        <div className={s.row}>
          <Button type="submit" appearance="primary" disabled={pending}>
            {pending ? 'Saving…' : words.submit}
          </Button>
        </div>
      </form>
    </>
  );
}

/**
 * `/brand/tests/v2`'s body: the five tests' consent form until the person agreed to the current words (saying so when
 * they agreed to older ones), then the overview.
 */
export function TestsV2Home({
  consents,
  cards,
}: {
  consents: readonly ConsentRecord[];
  cards: readonly V2OverviewCard[];
}) {
  if (!hasCurrentConsentV2(consents, 'tests'))
    return <TestsConsentForm renewal={activeConsent(consents, 'tests') !== null} />;
  return <TestsV2Overview cards={cards} />;
}
