'use client';
// The buttons that open a test (#541): *Start* for a first take, and *Retake* for a finished test, which asks first,
// since a retake starts every question again; the earlier result is kept. The server opens the test, or says why not.
import {
  Button,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
  DialogTrigger,
  MessageBar,
  MessageBarBody,
} from '@fluentui/react-components';
import { useState, useTransition } from 'react';
import { type TestActionState, startTest } from '../server/actions';
import { useBrandStyles } from './brand-page';
import { RETAKE_EXPLAINED } from './content';

/** Runs `startTest(key)` and keeps its message, if it didn't open the test. */
function useStartTest(key: string) {
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<TestActionState>({});
  const start = () => {
    setResult({});
    startTransition(async () => {
      setResult(await startTest(key));
    });
  };
  return { pending, error: result.error, start };
}

/** Why the test didn't open, under its button. */
function ActionError({ error }: { error: string | undefined }) {
  if (!error) return null;
  return (
    <MessageBar intent="error" role="alert">
      <MessageBarBody>{error}</MessageBarBody>
    </MessageBar>
  );
}

/**
 * *Start* a first take of the test `key`, named `title` for screen readers. Primary by default; the tests' overview
 * makes only the next test's *Start* primary, so a page has one primary action (#690).
 */
export function StartTestButton({
  testKey,
  title,
  appearance = 'primary',
}: {
  testKey: string;
  title: string;
  appearance?: 'primary' | 'secondary';
}) {
  const s = useBrandStyles();
  const { pending, error, start } = useStartTest(testKey);
  return (
    <>
      <Button appearance={appearance} data-appearance={appearance} disabled={pending} onClick={start}>
        {pending ? 'Opening…' : 'Start'}
        <span className={s.visuallyHidden}> {title}</span>
      </Button>
      <ActionError error={error} />
    </>
  );
}

/**
 * *Retake* the finished test `key`, after a dialog that says the earlier result is kept; *Cancel* changes nothing.
 * `className` styles the button, such as a larger touch target on the roadmap (#565).
 */
export function RetakeTestButton({
  testKey,
  title,
  className,
}: {
  testKey: string;
  title: string;
  className?: string;
}) {
  const s = useBrandStyles();
  const [open, setOpen] = useState(false);
  const { pending, error, start } = useStartTest(testKey);
  return (
    <>
      <Dialog open={open} onOpenChange={(_, data) => setOpen(data.open)}>
        <DialogTrigger disableButtonEnhancement>
          <Button disabled={pending} className={className}>
            {pending ? 'Opening…' : 'Retake'}
            <span className={s.visuallyHidden}> {title}</span>
          </Button>
        </DialogTrigger>
        <DialogSurface>
          <DialogBody>
            <DialogTitle>Retake {title}?</DialogTitle>
            <DialogContent>{RETAKE_EXPLAINED}</DialogContent>
            <DialogActions>
              <DialogTrigger disableButtonEnhancement>
                <Button>Cancel</Button>
              </DialogTrigger>
              <Button
                appearance="primary"
                onClick={() => {
                  setOpen(false);
                  start();
                }}
              >
                Retake the test
              </Button>
            </DialogActions>
          </DialogBody>
        </DialogSurface>
      </Dialog>
      <ActionError error={error} />
    </>
  );
}
