'use client';
// *Your brand data* on the account page (#547, ADR-0050): download all of it as one JSON file, or delete all of it
// after typing `delete`. The page shows the card only to someone with brand data. A download is made in the browser
// from the site's own route, so a refusal is said here; a deletion goes through a Server Action that checks the
// session and the word again. Once deleted, the card says so and offers nothing more; the next load has no card.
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
  makeStyles,
  mergeClasses,
  tokens,
} from '@fluentui/react-components';
import { ArrowDownload20Regular, Delete20Regular } from '@fluentui/react-icons';
import { useEffect, useRef, useState, useTransition } from 'react';
import { AccountSection } from '@/modules/auth/ui/account-layout';
import { TextField } from '@/modules/auth/ui/fields';
import { TextLink } from '@/shared/ui/links';
import { fetchBrandExport, saveFile } from '../client/download';
import { BRAND_PRIVACY_HREF } from '../domain/consent';
import { BRAND_DELETE_WORD, DELETE_MESSAGES, EXPORT_MESSAGES, isDeleteConfirmed } from '../domain/my-data';
import { deleteMyBrandData } from '../server/actions';

const useStyles = makeStyles({
  actions: { display: 'flex', flexWrap: 'wrap', gap: tokens.spacingHorizontalS },
  danger: {
    backgroundColor: tokens.colorStatusDangerBackground3,
    color: tokens.colorNeutralForegroundOnBrand,
    ':hover': { backgroundColor: tokens.colorStatusDangerForeground1, color: tokens.colorNeutralForegroundOnBrand },
    ':hover:active': {
      backgroundColor: tokens.colorStatusDangerForeground1,
      color: tokens.colorNeutralForegroundOnBrand,
    },
  },
  dialogText: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalL },
  plain: { margin: 0 },
});

/**
 * The account page's *Your brand data* card, drawn only when `hasData` (the server read a brand profile): someone with
 * no brand data sees nothing of it. `download` and `save` are the browser's download, swapped in tests.
 */
export function BrandDataCard({
  hasData,
  download = fetchBrandExport,
  save = saveFile,
}: {
  hasData: boolean;
  download?: typeof fetchBrandExport;
  save?: (file: Blob, fileName: string) => void;
}) {
  const s = useStyles();
  const [downloading, setDownloading] = useState(false);
  const [downloaded, setDownloaded] = useState<string | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [deleting, startDeleting] = useTransition();
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleted, setDeleted] = useState(false);
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState('');
  const confirmed = isDeleteConfirmed(typed);
  const surface = useRef<HTMLDivElement>(null);

  // The field takes the focus once Fluent has run its own first-focus step, which happens in the dialog's effects.
  useEffect(() => {
    if (!open) return;
    const timer = setTimeout(() => surface.current?.querySelector<HTMLInputElement>('input[name="confirm"]')?.focus());
    return () => clearTimeout(timer);
  }, [open]);

  async function onDownload() {
    setDownloading(true);
    setDownloaded(null);
    setDownloadError(null);
    const outcome = await download();
    setDownloading(false);
    if (!outcome.ok) {
      setDownloadError(EXPORT_MESSAGES[outcome.problem]);
      return;
    }
    save(outcome.file, outcome.fileName);
    setDownloaded(outcome.fileName);
  }

  function onDelete() {
    if (!confirmed) return;
    const form = new FormData();
    form.set('confirm', typed);
    setOpen(false);
    setTyped('');
    setDeleteError(null);
    startDeleting(async () => {
      try {
        const result = await deleteMyBrandData(form);
        if (result.deleted) setDeleted(true);
        else setDeleteError(result.error ?? DELETE_MESSAGES.unavailable);
      } catch {
        setDeleteError(DELETE_MESSAGES.network);
      }
    });
  }

  if (!hasData) return null;
  if (deleted)
    return (
      <AccountSection title="Your brand data" description="What you gave the brand book, and what Xomoni made from it.">
        <MessageBar intent="success" role="status">
          <MessageBarBody>
            Your brand data is deleted from Xomoni’s server: your answers, results, interview, analyses, brand book and
            coach messages. Your Xomoni account stays.
          </MessageBarBody>
        </MessageBar>
      </AccountSection>
    );

  return (
    <AccountSection
      title="Your brand data"
      description={
        <>
          What you gave the brand book, and what Xomoni made from it, kept on Xomoni’s server. Download a copy or delete
          it at any time. <TextLink href={BRAND_PRIVACY_HREF}>How your brand data is kept</TextLink>
        </>
      }
      wide
    >
      <div className={s.actions}>
        <Button
          icon={<ArrowDownload20Regular />}
          onClick={() => void onDownload()}
          disabled={downloading || deleting}
        >
          {downloading ? 'Preparing your download…' : 'Download my brand data'}
        </Button>
        <Dialog
          open={open}
          onOpenChange={(_, data) => {
            setOpen(data.open);
            setTyped('');
          }}
        >
          <DialogTrigger disableButtonEnhancement>
            <Button
              className={mergeClasses(!deleting && s.danger)}
              icon={<Delete20Regular />}
              disabled={deleting}
              data-variant="danger"
            >
              {deleting ? 'Deleting…' : 'Delete my brand data'}
            </Button>
          </DialogTrigger>
          <DialogSurface ref={surface}>
            <form
              onSubmit={(event) => {
                event.preventDefault();
                onDelete();
              }}
            >
              <DialogBody>
                <DialogTitle>Delete your brand data?</DialogTitle>
                <DialogContent className={s.dialogText}>
                  <p className={s.plain}>
                    This deletes, at once and for good, your goal, your tests’ answers and results, your interview, your
                    analyses, your brand book with every version, your coach messages and your activity from Xomoni’s
                    server. Your Xomoni account stays. Download a copy first if you want to keep one.
                  </p>
                  <TextField
                    label={`Type ${BRAND_DELETE_WORD} to confirm`}
                    name="confirm"
                    autoComplete="off"
                    autoCapitalize="off"
                    spellCheck={false}
                    onInput={(event) => setTyped(event.currentTarget.value)}
                  />
                </DialogContent>
                <DialogActions>
                  <DialogTrigger disableButtonEnhancement>
                    <Button>Cancel</Button>
                  </DialogTrigger>
                  <Button
                    type="submit"
                    appearance="primary"
                    className={mergeClasses(confirmed && s.danger)}
                    disabled={!confirmed}
                    data-variant="danger"
                  >
                    Delete brand data
                  </Button>
                </DialogActions>
              </DialogBody>
            </form>
          </DialogSurface>
        </Dialog>
      </div>
      {downloaded && (
        <MessageBar intent="success" role="status">
          <MessageBarBody>Your download has started: {downloaded}</MessageBarBody>
        </MessageBar>
      )}
      {downloadError && (
        <MessageBar intent="error" role="alert">
          <MessageBarBody>{downloadError}</MessageBarBody>
        </MessageBar>
      )}
      {deleteError && (
        <MessageBar intent="error" role="alert">
          <MessageBarBody>{deleteError}</MessageBarBody>
        </MessageBar>
      )}
    </AccountSection>
  );
}
