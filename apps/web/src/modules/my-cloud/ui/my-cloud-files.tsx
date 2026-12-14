'use client';
// The files in the person's Saved Messages, in My Cloud's connected step (#699, ADR-0069 §2): a labelled list, newest
// first, each file with an icon for its kind (named for screen readers), its name as plain text (cut with an ellipsis
// on screen, whole for a screen reader and in its tooltip, in its own direction so a Persian name reads right to left),
// its size and its date in the person's locale. More come as the end of the list scrolls into view, or with
// *Show more* for a keyboard. Nothing here is fetched from or sent to Xomoni: the files come from the page's state.
import { Button, Spinner, makeStyles, tokens } from '@fluentui/react-components';
import {
  CodeRegular,
  DocumentOnePageRegular,
  DocumentPdfRegular,
  DocumentRegular,
  DocumentTableRegular,
  DocumentTextRegular,
  FolderZipRegular,
  ImageRegular,
  MusicNote2Regular,
  SlideTextRegular,
  VideoRegular,
} from '@fluentui/react-icons';
import { type ComponentType, useEffect, useId, useRef, useState } from 'react';
import { useBrandStyles } from '@/modules/brand/ui/brand-page';
import { type FilesProblem, type FilesState, canReadMore } from '../client/my-cloud-machine';
import { type CloudFile, type FileKind, formatSize } from '../domain/files';
import { FILES, FILE_KIND_LABELS } from './my-cloud-content';

const useStyles = makeStyles({
  region: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalM, minWidth: 0 },
  list: { listStyleType: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column' },
  item: {
    display: 'grid',
    gridTemplateColumns: 'auto minmax(0, 1fr)',
    alignItems: 'center',
    columnGap: tokens.spacingHorizontalM,
    minHeight: '44px',
    paddingBlock: tokens.spacingVerticalS,
    borderBottom: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
  },
  icon: { display: 'inline-flex', color: tokens.colorBrandForeground1, fontSize: '24px' },
  // The name beside its size and date where they fit, the size and date on a line of their own below it where they
  // don't (a phone): one wrapping line, so no width needs a media query.
  body: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'baseline',
    minWidth: 0,
    columnGap: tokens.spacingHorizontalL,
    rowGap: tokens.spacingVerticalXXS,
  },
  name: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: '12rem',
    minWidth: 0,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
    color: tokens.colorNeutralForeground1,
  },
  meta: {
    display: 'flex',
    flexShrink: 0,
    gap: tokens.spacingHorizontalM,
    color: tokens.colorNeutralForeground3,
    fontSize: tokens.fontSizeBase200,
    fontVariantNumeric: 'tabular-nums',
    whiteSpace: 'nowrap',
  },
  touch: { minHeight: '44px' },
  sentinel: { height: '1px' },
});

/** The icon of each kind of file. */
const KIND_ICONS: Readonly<Record<FileKind, ComponentType>> = {
  picture: ImageRegular,
  video: VideoRegular,
  audio: MusicNote2Regular,
  pdf: DocumentPdfRegular,
  document: DocumentTextRegular,
  spreadsheet: DocumentTableRegular,
  presentation: SlideTextRegular,
  archive: FolderZipRegular,
  code: CodeRegular,
  text: DocumentOnePageRegular,
  other: DocumentRegular,
};

/** A file's date in the person's locale, short (`Dec 14, 2026`); the empty string for a date that isn't one. */
export function fileDate(iso: string, locale?: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(date);
}

/** One file: its kind's icon (an image named by the kind), its name, its size and its date. */
function FileRow({ file }: { file: CloudFile }) {
  const own = useStyles();
  const Icon = KIND_ICONS[file.kind];
  return (
    <li className={own.item} data-file-kind={file.kind}>
      <span role="img" aria-label={FILE_KIND_LABELS[file.kind]} className={own.icon}>
        <Icon />
      </span>
      <span className={own.body}>
        <span className={own.name} dir="auto" title={file.name}>
          {file.name}
        </span>
        <span className={own.meta}>
          <span>{formatSize(file.size)}</span>
          <time dateTime={file.date}>{fileDate(file.date)}</time>
        </span>
      </span>
    </li>
  );
}

/** *Try again* after a failed read: at once after a network failure, after the wait Telegram asked for otherwise. */
function Retry({ problem, onRetry }: { problem: FilesProblem; onRetry: () => void }) {
  const s = useBrandStyles();
  const own = useStyles();
  const [waited, setWaited] = useState(problem.kind !== 'flood');

  useEffect(() => {
    if (problem.kind !== 'flood') return;
    const timer = window.setTimeout(() => setWaited(true), problem.waitSeconds * 1000);
    return () => window.clearTimeout(timer);
  }, [problem]);

  return (
    <div className={s.stack}>
      <p role="alert" className={s.text}>
        {problem.kind === 'flood' ? FILES.flood(problem.waitSeconds) : FILES.network}
      </p>
      {problem.kind === 'flood' && waited && (
        <p role="status" className={s.muted}>
          {FILES.floodOver}
        </p>
      )}
      <div className={s.row}>
        <Button className={own.touch} onClick={onRetry} disabledFocusable={!waited}>
          {FILES.retry}
        </Button>
      </div>
    </div>
  );
}

/**
 * The person's files as read so far (`files`), with what comes next: reading, *Show more*, the end, the empty list, or
 * why a read failed. `onMore` reads the next page, or the same one again after a failure.
 */
export function CloudFiles({ files, onMore }: { files: FilesState; onMore: () => void }) {
  const s = useBrandStyles();
  const own = useStyles();
  const headingId = useId();
  const sentinel = useRef<HTMLDivElement>(null);
  const more = canReadMore(files);
  const empty = files.loaded && files.files.length === 0 && files.next === null;

  // The end of the list scrolled into view reads the next page, as long as one follows and nothing failed.
  useEffect(() => {
    const target = sentinel.current;
    if (!more || !target || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) onMore();
      },
      { rootMargin: '200px 0px' },
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, [more, onMore]);

  return (
    <section className={own.region} aria-labelledby={headingId} aria-busy={files.loading}>
      <h3 id={headingId} className={s.subtitle}>
        {FILES.heading}
      </h3>
      <p className={s.text}>{FILES.text}</p>
      {files.files.length > 0 && (
        <ul className={own.list} aria-labelledby={headingId}>
          {files.files.map((file) => (
            <FileRow key={file.id} file={file} />
          ))}
        </ul>
      )}
      {empty && (
        <div className={s.stack}>
          <p className={s.lead}>{FILES.empty}</p>
          <p className={s.muted}>{FILES.emptyNote}</p>
        </div>
      )}
      {files.loading && !files.loaded && <Spinner size="small" label={FILES.loading} />}
      {files.problem && <Retry problem={files.problem} onRetry={onMore} />}
      {files.loaded && files.next !== null && !files.problem && (
        <>
          <div ref={sentinel} className={own.sentinel} aria-hidden />
          <div className={s.row}>
            <Button className={own.touch} onClick={onMore} disabledFocusable={files.loading}>
              {files.loading ? FILES.loadingMore : FILES.more}
            </Button>
          </div>
        </>
      )}
      {files.loaded && files.next === null && files.files.length > 0 && <p className={s.muted}>{FILES.end}</p>}
    </section>
  );
}
