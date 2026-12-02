'use client';
// /brand/book/print (#543): the brand book as A4 pages, to print or save as a PDF with the browser's own print dialog.
// No site chrome: a cover page with the book's title, the cover section (the name the person put on it) and the date,
// then the contents and each section on a new page, in light colours whatever the system's theme. *Download PDF*
// records the export (which moves the person to `book_edited`) and opens the print dialog; the bar it sits in never
// prints (`data-print="hide"`). The paper size and the page breaks are in `app/globals.css` (`@page book`).
import { Button, FluentProvider, makeStyles, tokens, typographyStyles } from '@fluentui/react-components';
import { Print16Regular } from '@fluentui/react-icons';
import { useState } from 'react';
import { siteLight } from '@/shared/ui/fluent-provider';
import { ButtonLink } from '@/shared/ui/links';
import { readBook } from '../domain/display';
import { formatDay } from '../domain/history';
import type { BookRecord, BookVersion } from '../domain/book-versions';
import { BRAND_ROUTES } from '../domain/routes';
import { recordBookExport } from '../server/actions';
import { callAction } from './action-call';
import { BrandBlocks, BrandBookView, BrandSection } from './blocks';
import { BOOK_NOT_A_DIAGNOSIS, PRINT_LEAD } from './book-content';

const useStyles = makeStyles({
  // The light theme's own background, so the sheet is light on screen in a dark system too.
  root: {
    minHeight: '100dvh',
    backgroundColor: tokens.colorNeutralBackground3,
    color: tokens.colorNeutralForeground1,
    '@media print': { minHeight: 'auto' },
  },
  bar: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: tokens.spacingHorizontalM,
    padding: `${tokens.spacingVerticalM} ${tokens.spacingHorizontalL}`,
    backgroundColor: tokens.colorNeutralBackground1,
    borderBottom: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
  },
  barText: { margin: 0, color: tokens.colorNeutralForeground3, fontSize: tokens.fontSizeBase200, flexBasis: '320px' },
  // On screen, an A4-wide sheet; on paper, the page itself (`@page book`).
  sheet: {
    boxSizing: 'border-box',
    width: '100%',
    maxWidth: '210mm',
    margin: '0 auto',
    padding: `${tokens.spacingVerticalXXL} ${tokens.spacingHorizontalXL}`,
    backgroundColor: tokens.colorNeutralBackground1,
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalXXL,
    // On paper, the page itself, on the paper's own white (`app/globals.css`).
    '@media print': { maxWidth: 'none', padding: 0, gap: 0 },
  },
  cover: {
    display: 'flex',
    flexDirection: 'column',
    justifyContent: 'center',
    gap: tokens.spacingVerticalL,
    minHeight: '60vh',
    '@media print': { minHeight: '240mm', breakAfter: 'page' },
  },
  kicker: {
    ...typographyStyles.caption1Strong,
    margin: 0,
    textTransform: 'uppercase',
    letterSpacing: '0.08em',
    color: tokens.colorBrandForeground1,
  },
  title: { ...typographyStyles.title1, margin: 0, overflowWrap: 'anywhere' },
  meta: { margin: 0, color: tokens.colorNeutralForeground3, fontSize: tokens.fontSizeBase200 },
  note: { ...typographyStyles.caption1, margin: 0, color: tokens.colorNeutralForeground3 },
  contents: { '@media print': { breakAfter: 'page' } },
  contentsTitle: { ...typographyStyles.subtitle1, margin: `0 0 ${tokens.spacingVerticalM}` },
  contentsList: { margin: 0, paddingInlineStart: tokens.spacingHorizontalXL },
  // Each section starts a new page on paper; on screen, a rule between them.
  section: {
    paddingTop: tokens.spacingVerticalXXL,
    borderTop: `${tokens.strokeWidthThin} dashed ${tokens.colorNeutralStroke2}`,
    '@media print': { breakBefore: 'page', borderTop: 'none', paddingTop: 0 },
  },
  end: {
    paddingTop: tokens.spacingVerticalXL,
    borderTop: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
  },
});

/** The print view: a bar to download the PDF (screen only), the cover page, the contents and every section. */
export function BookPrint({ book, version }: { book: BookRecord; version: BookVersion }) {
  const own = useStyles();
  const [opening, setOpening] = useState(false);
  const document = readBook(version.sections);
  const cover = document.sections.find((section) => section.key === 'cover') ?? null;
  const rest = document.sections.filter((section) => section !== cover);

  const download = async () => {
    setOpening(true);
    // Recording the export never stands in the way of printing.
    await callAction(() => recordBookExport(book.id)).catch(() => undefined);
    setOpening(false);
    window.print();
  };

  return (
    <FluentProvider theme={siteLight} className={own.root}>
      <div className={own.bar} data-print="hide" role="region" aria-label="Print your brand book">
        <Button appearance="primary" icon={<Print16Regular />} disabled={opening} onClick={() => void download()}>
          Download PDF
        </Button>
        <ButtonLink href={BRAND_ROUTES.book} appearance="secondary">
          Back to your brand book
        </ButtonLink>
        <p className={own.barText}>{PRINT_LEAD}</p>
      </div>
      <main className={own.sheet} data-print="book">
        <section className={own.cover} aria-labelledby="book-print-title">
          <p className={own.kicker}>Personal brand book</p>
          <h1 id="book-print-title" className={own.title} dir="auto">
            {book.title}
          </h1>
          {cover && <BrandBlocks blocks={cover.blocks} headingLevel={2} />}
          <p className={own.meta}>Version of {formatDay(version.createdAt)}</p>
          <p className={own.note}>{BOOK_NOT_A_DIAGNOSIS}</p>
        </section>
        {document.unreadable ? (
          <BrandBookView sections={version.sections} headingLevel={2} />
        ) : (
          <>
            <nav className={own.contents} aria-labelledby="book-print-contents">
              <h2 id="book-print-contents" className={own.contentsTitle}>
                Contents
              </h2>
              <ol className={own.contentsList}>
                {rest.map((section, i) => (
                  <li key={`${section.key ?? 'part'}-${String(i)}`} dir="auto">
                    {section.title}
                  </li>
                ))}
              </ol>
            </nav>
            {rest.map((section, i) => (
              <div key={`${section.key ?? 'part'}-${String(i)}`} className={own.section}>
                <BrandSection section={section} headingLevel={2} />
              </div>
            ))}
          </>
        )}
        <p className={`${own.note} ${own.end}`}>{`${BOOK_NOT_A_DIAGNOSIS} Made with Xomoni.`}</p>
      </main>
    </FluentProvider>
  );
}
