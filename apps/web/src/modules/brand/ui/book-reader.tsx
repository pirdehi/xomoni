'use client';
// Reading the brand book (#543): its title, the version shown, a table of contents of its twenty sections, and each
// section drawn by the shared renderer (`blocks.tsx`, #545), every text a React text node, never HTML. One column that
// reads on a phone; the contents are links to each section. The way on: edit it, its versions, print it.
import { makeStyles, tokens, typographyStyles } from '@fluentui/react-components';
import { ButtonLink, TextLink } from '@/shared/ui/links';
import { readBook } from '../domain/display';
import { formatDay } from '../domain/history';
import { type BookRecord, type BookVersion, SOURCE_LABELS } from '../domain/book-versions';
import { BRAND_ROUTES } from '../domain/routes';
import { BrandBookView, BrandSection } from './blocks';
import { BOOK_NOT_A_DIAGNOSIS, BOOK_READER_LEAD } from './book-content';
import { NonClinicalNote, useBrandStyles } from './brand-page';

const useStyles = makeStyles({
  contents: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalS,
    padding: tokens.spacingHorizontalL,
    border: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
    borderRadius: tokens.borderRadiusXLarge,
  },
  contentsTitle: { ...typographyStyles.subtitle2, margin: 0 },
  contentsList: {
    margin: 0,
    paddingInlineStart: tokens.spacingHorizontalXL,
    columnGap: tokens.spacingHorizontalXXL,
    '@media (min-width: 640px)': { columns: 2 },
    '& li': { padding: `${tokens.spacingVerticalXXS} 0`, breakInside: 'avoid' },
  },
  sections: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalXXL, minWidth: 0 },
  // A section's anchor clears the site's sticky header when the contents link to it.
  anchor: { scrollMarginTop: '80px', minWidth: 0 },
});

/** The id of a section's anchor on the page. */
export const sectionAnchor = (key: string) => `section-${key}`;

/** A version's date and where it came from: `2 December 2026 · Edited by you`. */
export function versionLine(version: BookVersion): string {
  return `${formatDay(version.createdAt)} · ${SOURCE_LABELS[version.source]}`;
}

/**
 * The book's sections with a table of contents: each a link to its section. A version whose sections can't be read
 * at all is shown as stored, read-only, by the shared renderer.
 */
export function BookContents({ sections }: { sections: unknown }) {
  const own = useStyles();
  const document = readBook(sections);
  if (document.unreadable || document.sections.length === 0)
    return <BrandBookView sections={sections} headingLevel={2} />;
  return (
    <>
      <nav className={own.contents} aria-labelledby="book-contents">
        <h2 id="book-contents" className={own.contentsTitle}>
          Contents
        </h2>
        <ol className={own.contentsList}>
          {document.sections.map((section, i) => (
            <li key={`${section.key ?? 'part'}-${String(i)}`}>
              <TextLink href={`#${sectionAnchor(section.key ?? String(i))}`}>
                {section.title || `Part ${String(i + 1)}`}
              </TextLink>
            </li>
          ))}
        </ol>
      </nav>
      <div className={own.sections}>
        {document.sections.map((section, i) => (
          <div
            key={`${section.key ?? 'part'}-${String(i)}`}
            id={sectionAnchor(section.key ?? String(i))}
            className={own.anchor}
          >
            <BrandSection section={section} headingLevel={2} />
          </div>
        ))}
      </div>
    </>
  );
}

/** `/brand/book` once the book is made: its title, the version shown, the way on, and the book itself. */
export function BookReader({ book, version }: { book: BookRecord; version: BookVersion }) {
  const s = useBrandStyles();
  return (
    <>
      <h1 className={s.title} dir="auto">
        {book.title}
      </h1>
      <p className={s.lead}>{BOOK_READER_LEAD}</p>
      <p className={s.muted}>Version of {versionLine(version)}</p>
      <NonClinicalNote text={BOOK_NOT_A_DIAGNOSIS} />
      <div className={s.row}>
        <ButtonLink href={BRAND_ROUTES.bookEdit} appearance="primary">
          Edit your book
        </ButtonLink>
        <ButtonLink href={BRAND_ROUTES.bookPrint} appearance="secondary">
          Download PDF
        </ButtonLink>
        <ButtonLink href={BRAND_ROUTES.bookVersions} appearance="subtle">
          Versions
        </ButtonLink>
      </div>
      <BookContents sections={version.sections} />
    </>
  );
}
