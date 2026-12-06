'use client';
// /brand/book/edit (#543): the brand book edited block by block. The book's title and the name on its cover come
// first (never sent to the brand AI); then one section at a time, chosen from the twenty, each with its blocks to
// change, add, move and delete. *Save changes* sends only what changed and keeps it as a new version; every earlier
// version is kept. Nothing is saved while a field breaks the blocks' rules, and the field says which. Changes not
// saved are protected: leaving by a link or *Cancel* asks first, and closing or reloading the tab has the browser ask.
// `?section=<key>` opens on that section, such as the visual direction from the glance card's *Edit your colours and
// fonts* (#566); any other value opens on the first.
import {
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
  Select,
  Spinner,
  makeStyles,
  tokens,
} from '@fluentui/react-components';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { BookSection } from '../domain/blocks';
import { type BookSectionKey, isBookSectionKey, sectionNumber } from '../domain/book';
import {
  BOOK_SAVE_MAX_BYTES,
  type BookSave,
  blockProblems,
  changedSections,
  draftValid,
  jsonBytes,
  nameOnCover,
  sectionProblemCount,
  titleProblem,
  withCoverName,
} from '../domain/book-editor';
import type { BookRecord, BookVersion } from '../domain/book-versions';
import { BRAND_PROBLEM_MESSAGES, type BrandProblem } from '../domain/problems';
import { BRAND_ROUTES } from '../domain/routes';
import { saveBrandBook } from '../server/actions';
import { callAction } from './action-call';
import { SectionEditor } from './block-editor';
import { COVER_PRIVATE, EDITOR_LEAD, LEAVE_UNSAVED } from './book-content';
import { BookProblemBar } from './book-maker';
import { versionLine } from './book-reader';
import { useBrandStyles } from './brand-page';
import { useDialogExit } from './dialog-exit';

const useStyles = makeStyles({
  picker: { display: 'flex', flexWrap: 'wrap', alignItems: 'flex-end', gap: tokens.spacingHorizontalS },
  select: { flexGrow: 1, flexBasis: '240px', minWidth: 0 },
  // The save bar stays in reach at the bottom of the screen while a long section is edited.
  bar: {
    position: 'sticky',
    bottom: 0,
    zIndex: 1,
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: tokens.spacingHorizontalS,
    padding: `${tokens.spacingVerticalM} 0`,
    borderTop: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
    backgroundColor: tokens.colorNeutralBackground2,
  },
});

/** Whether a click on `anchor` would leave this page for another of the site's pages, in this tab. */
function leavesPage(event: MouseEvent, anchor: HTMLAnchorElement): boolean {
  if (event.defaultPrevented || event.button !== 0) return false;
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return false;
  if (anchor.target && anchor.target !== '_self') return false;
  if (anchor.hasAttribute('download')) return false;
  const url = new URL(anchor.href, window.location.href);
  if (url.origin !== window.location.origin) return false;
  return url.pathname !== window.location.pathname || url.search !== window.location.search;
}

/**
 * Protects changes not saved while `dirty`: the browser asks before the tab closes or reloads, and a click on one of
 * the site's links is held for `onLeave` to ask first.
 */
function useUnsavedGuard(dirty: boolean, onLeave: (href: string) => void) {
  useEffect(() => {
    if (!dirty) return;
    const beforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    // In the capture phase, before Next.js's links act on the click.
    const click = (event: MouseEvent) => {
      const anchor = event.target instanceof Element ? event.target.closest('a[href]') : null;
      if (!(anchor instanceof HTMLAnchorElement) || !leavesPage(event, anchor)) return;
      event.preventDefault();
      onLeave(new URL(anchor.href, window.location.href).pathname);
    };
    window.addEventListener('beforeunload', beforeUnload);
    document.addEventListener('click', click, true);
    return () => {
      window.removeEventListener('beforeunload', beforeUnload);
      document.removeEventListener('click', click, true);
    };
  }, [dirty, onLeave]);
}

/**
 * The dialog that asks before changes not saved are left behind. *Leave without saving* closes it and leaves once it
 * is gone, so the next page isn't left hidden from assistive technology.
 */
function LeaveDialog({ open, onStay, onLeave }: { open: boolean; onStay: () => void; onLeave: () => void }) {
  const { surfaceMotion, exited } = useDialogExit();
  const leave = () => {
    void exited().then(onLeave);
    onStay();
  };
  return (
    <Dialog open={open} onOpenChange={(_, data) => (data.open ? undefined : onStay())} surfaceMotion={surfaceMotion}>
      <DialogSurface>
        <DialogBody>
          <DialogTitle>Leave without saving?</DialogTitle>
          <DialogContent>{LEAVE_UNSAVED}</DialogContent>
          <DialogActions>
            <Button appearance="primary" onClick={onStay}>
              Stay and keep editing
            </Button>
            <Button onClick={leave}>Leave without saving</Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}

/**
 * The editor: the title and the name on the cover, one section's blocks at a time, and *Save changes*. `start` (the
 * page's `?section=`, untrusted) names the section it opens on, when it is one of the book's.
 */
export function BookEditor({
  book,
  version,
  sections,
  start,
}: {
  book: BookRecord;
  version: BookVersion;
  sections: readonly BookSection[];
  start?: string | undefined;
}) {
  const s = useBrandStyles();
  const own = useStyles();
  const router = useRouter();
  const [draft, setDraft] = useState<readonly BookSection[]>(sections);
  const [title, setTitle] = useState(book.title);
  const [selected, setSelected] = useState<BookSectionKey>(() =>
    isBookSectionKey(start) && sections.some((found) => found.key === start) ? start : (sections[0]?.key ?? 'cover'),
  );
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<{ message: string; problem?: BrandProblem } | null>(null);
  const [leaving, setLeaving] = useState<string | null>(null);
  // Once the person chose to leave, or saved, nothing holds them back.
  const [gone, setGone] = useState(false);

  const changed = useMemo(() => changedSections(sections, draft), [sections, draft]);
  const changedCount = Object.keys(changed).length;
  const titleChanged = title !== book.title;
  const dirty = (changedCount > 0 || titleChanged) && !gone;
  const titleError = titleProblem(title);
  const valid = draftValid(draft) && titleError === null;
  const section = draft.find((found) => found.key === selected) ?? draft[0];
  const cover = draft.find((found) => found.key === 'cover');
  const name = cover ? nameOnCover(cover) : '';
  const nameError = cover ? (blockProblems({ type: 'heading', text: name }).text ?? null) : null;

  const hold = useCallback((href: string) => setLeaving(href), []);
  useUnsavedGuard(dirty, hold);

  const go = (href: string) => {
    setGone(true);
    setLeaving(null);
    router.push(href);
  };

  const put = (next: BookSection) =>
    setDraft((current) => current.map((found) => (found.key === next.key ? next : found)));

  const save = async () => {
    setProblem(null);
    const input: BookSave = {
      book: book.id,
      base: version.id,
      ...(titleChanged ? { title } : {}),
      sections: changed,
    };
    if (jsonBytes(input) > BOOK_SAVE_MAX_BYTES) {
      setProblem({ message: BRAND_PROBLEM_MESSAGES.book_too_large, problem: 'book_too_large' });
      return;
    }
    setSaving(true);
    try {
      const result = await callAction(() => saveBrandBook(input));
      if ('versionId' in result && result.versionId) {
        setGone(true);
        router.push(BRAND_ROUTES.book);
        router.refresh();
        return;
      }
      setProblem({ message: result.error ?? BRAND_PROBLEM_MESSAGES.failed, problem: result.problem });
    } finally {
      setSaving(false);
    }
  };

  if (!section) return null;
  const place = sectionNumber(section.key);
  const index = draft.indexOf(section);

  return (
    <>
      <h1 className={s.title}>Edit your brand book</h1>
      <p className={s.lead}>{EDITOR_LEAD}</p>
      <p className={s.muted}>Editing the version of {versionLine(version)}</p>

      <section className={s.card} aria-labelledby="book-cover-fields">
        <h2 id="book-cover-fields" className={s.subtitle}>
          Title and cover
        </h2>
        <Field
          label="Book title"
          {...(titleError ? { validationMessage: titleError, validationState: 'error' as const } : {})}
        >
          <Input value={title} dir="auto" onChange={(_, data) => setTitle(data.value)} />
        </Field>
        {cover && (
          <Field
            label="Name on the cover"
            hint="The cover’s first heading. Write the name you want your book to carry."
            {...(nameError ? { validationMessage: nameError, validationState: 'error' as const } : {})}
          >
            <Input value={name} dir="auto" onChange={(_, data) => put(withCoverName(cover, data.value))} />
          </Field>
        )}
        <p className={s.muted}>{COVER_PRIVATE}</p>
      </section>

      <div className={own.picker}>
        <Field className={own.select} label="Section to edit">
          <Select value={section.key} onChange={(_, data) => setSelected(data.value as BookSectionKey)}>
            {draft.map((found) => {
              const problems = sectionProblemCount(found);
              const note = problems > 0 ? ' (to fix)' : changed[found.key] ? ' (changed)' : '';
              return (
                <option key={found.key} value={found.key}>
                  {`${String(sectionNumber(found.key))}. ${found.title}${note}`}
                </option>
              );
            })}
          </Select>
        </Field>
        <Button disabled={index <= 0} onClick={() => setSelected(draft[index - 1]?.key ?? section.key)}>
          Previous section
        </Button>
        <Button disabled={index >= draft.length - 1} onClick={() => setSelected(draft[index + 1]?.key ?? section.key)}>
          Next section
        </Button>
      </div>

      <section className={s.card} aria-labelledby="book-section-editing">
        <h2 id="book-section-editing" className={s.subtitle} dir="auto">
          {`${String(place)}. ${section.title}`}
        </h2>
        <SectionEditor key={section.key} section={section} onChange={put} />
      </section>

      <div className={own.bar}>
        <Button appearance="primary" disabled={!dirty || !valid || saving} onClick={() => void save()}>
          Save changes
        </Button>
        <Button disabled={saving} onClick={() => (dirty ? setLeaving(BRAND_ROUTES.book) : go(BRAND_ROUTES.book))}>
          Cancel
        </Button>
        {saving && <Spinner size="tiny" labelPosition="after" label="Saving…" />}
        <p className={s.muted} role="status">
          {!valid
            ? 'Fix the fields marked in red before you save.'
            : dirty
              ? `${String(changedCount)} ${changedCount === 1 ? 'section' : 'sections'} changed${titleChanged ? ', and the title' : ''}. Not saved yet.`
              : 'No changes yet.'}
        </p>
      </div>
      {problem && <BookProblemBar problem={problem} onRetry={() => void save()} />}
      {problem === null && !valid && (
        <MessageBar intent="warning">
          <MessageBarBody>{BRAND_PROBLEM_MESSAGES.invalid_book}</MessageBarBody>
        </MessageBar>
      )}
      <LeaveDialog
        open={leaving !== null}
        onStay={() => setLeaving(null)}
        onLeave={() => go(leaving ?? BRAND_ROUTES.book)}
      />
    </>
  );
}
