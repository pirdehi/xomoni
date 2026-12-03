'use client';
// The brand book's versions (#543): every version kept, newest first, each with its date and where it came from (made
// by the brand AI, edited by the person, or restored), and one version read-only with *Restore*. Restoring asks first,
// then makes the old version the book again as a new version, so the one shown before is kept too; *Cancel* changes
// nothing.
import {
  Badge,
  Button,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
  DialogTrigger,
  Spinner,
  makeStyles,
  tokens,
} from '@fluentui/react-components';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { ButtonLink, TextLink } from '@/shared/ui/links';
import { type BookRecord, type BookVersion, type BookVersionSummary, SOURCE_LABELS } from '../domain/book-versions';
import { formatDay } from '../domain/history';
import { BRAND_PROBLEM_MESSAGES, type BrandProblem } from '../domain/problems';
import { BRAND_ROUTES, bookVersionPath } from '../domain/routes';
import { restoreBookVersion } from '../server/actions';
import { callAction } from './action-call';
import { BOOK_NOT_A_DIAGNOSIS, RESTORE_EXPLAINED, VERSIONS_LEAD } from './book-content';
import { BookProblemBar } from './book-maker';
import { BookContents, versionLine } from './book-reader';
import { useDialogExit } from './dialog-exit';
import { NonClinicalNote, useBrandStyles } from './brand-page';

const useStyles = makeStyles({
  list: { margin: 0, padding: 0, listStyleType: 'none', display: 'flex', flexDirection: 'column' },
  item: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: tokens.spacingHorizontalS,
    padding: `${tokens.spacingVerticalS} 0`,
    borderBottom: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
  },
  source: { color: tokens.colorNeutralForeground3 },
});

/** `/brand/book/versions`: every version, newest first, the one shown marked. */
export function BookVersions({ book, versions }: { book: BookRecord; versions: readonly BookVersionSummary[] }) {
  const s = useBrandStyles();
  const own = useStyles();
  return (
    <>
      <h1 className={s.title}>Versions of your brand book</h1>
      <p className={s.lead}>{VERSIONS_LEAD}</p>
      {versions.length === 0 ? (
        <p className={s.text}>There are no versions yet.</p>
      ) : (
        <section className={s.card} aria-label="Versions">
          <ol className={own.list}>
            {versions.map((version) => (
              <li key={version.id} className={own.item}>
                <TextLink href={bookVersionPath(version.id)}>{formatDay(version.createdAt)}</TextLink>
                <span className={own.source}>{SOURCE_LABELS[version.source]}</span>
                {version.id === book.currentVersionId && (
                  <Badge appearance="tint" color="brand">
                    Shown now
                  </Badge>
                )}
              </li>
            ))}
          </ol>
        </section>
      )}
      <div className={s.row}>
        <ButtonLink href={BRAND_ROUTES.book} appearance="secondary">
          Back to your brand book
        </ButtonLink>
      </div>
    </>
  );
}

/** *Restore this version*, after a dialog that says the version shown now is kept; *Cancel* changes nothing. */
function RestoreVersion({ version }: { version: BookVersion }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [problem, setProblem] = useState<{ message: string; problem?: BrandProblem } | null>(null);
  const { surfaceMotion, exited } = useDialogExit();

  const restore = async () => {
    const closed = exited();
    setOpen(false);
    setProblem(null);
    setPending(true);
    try {
      const result = await callAction(() => restoreBookVersion(version.id));
      if ('versionId' in result && result.versionId) {
        // Once the dialog is gone, so the book opens visible to assistive technology.
        await closed;
        router.push(BRAND_ROUTES.book);
        router.refresh();
        return;
      }
      setProblem({ message: result.error ?? BRAND_PROBLEM_MESSAGES.failed, problem: result.problem });
    } finally {
      setPending(false);
    }
  };

  return (
    <>
      <Dialog open={open} onOpenChange={(_, data) => setOpen(data.open)} surfaceMotion={surfaceMotion}>
        <DialogTrigger disableButtonEnhancement>
          <Button appearance="primary" disabled={pending}>
            Restore this version
          </Button>
        </DialogTrigger>
        <DialogSurface>
          <DialogBody>
            <DialogTitle>Restore this version?</DialogTitle>
            <DialogContent>{RESTORE_EXPLAINED}</DialogContent>
            <DialogActions>
              <DialogTrigger disableButtonEnhancement>
                <Button>Cancel</Button>
              </DialogTrigger>
              <Button appearance="primary" onClick={() => void restore()}>
                Restore
              </Button>
            </DialogActions>
          </DialogBody>
        </DialogSurface>
      </Dialog>
      {pending && <Spinner size="tiny" labelPosition="after" label="Restoring…" />}
      {problem && <BookProblemBar problem={problem} onRetry={() => void restore()} />}
    </>
  );
}

/** `/brand/book/versions/<id>`: one version, read-only, with *Restore* unless it is the one shown now. */
export function BookVersionView({
  book,
  version,
  current,
}: {
  book: BookRecord;
  version: BookVersion;
  current: boolean;
}) {
  const s = useBrandStyles();
  return (
    <>
      <h1 className={s.title} dir="auto">
        {book.title}
      </h1>
      <p className={s.lead}>Version of {versionLine(version)}</p>
      <NonClinicalNote text={BOOK_NOT_A_DIAGNOSIS} />
      <div className={s.row}>
        {current ? (
          <Badge appearance="tint" color="brand">
            This is the version shown now
          </Badge>
        ) : (
          <RestoreVersion version={version} />
        )}
        <ButtonLink href={BRAND_ROUTES.bookVersions} appearance="secondary">
          All versions
        </ButtonLink>
      </div>
      <BookContents sections={version.sections} />
    </>
  );
}
