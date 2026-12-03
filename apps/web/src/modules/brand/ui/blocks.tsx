'use client';

// The brand book's read-only renderer (#545): blocks, sections and whole documents (a book's version, an analysis),
// for the super-admin's console now and the person's own My Brand Book later. Every text is a React text node, so
// nothing stored is ever parsed as HTML and the site's Trusted Types policy is never asked (ADR-0014); a colour reaches
// a style only once it is #RRGGBB. A palette shows its contrast check under it, and a typography block its two fonts
// as specimens drawn in themselves (#566), each font only one of the list, self-hosted.
import { makeStyles, tokens, typographyStyles } from '@fluentui/react-components';
import { Fragment, createElement, type ReactNode } from 'react';
import type { Block } from '../domain/blocks';
import { isBookSectionKey, sectionTitle } from '../domain/book';
import { checkPalette } from '../domain/contrast';
import { readBook, readDocument, type DisplayDocument, type DisplaySection } from '../domain/display';
import { PaletteCheckNote } from './palette-check';
import { FontPair } from './type-specimen';

const useStyles = makeStyles({
  document: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalL, minWidth: 0 },
  section: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalS, minWidth: 0 },
  sectionTitle: { ...typographyStyles.subtitle2, margin: 0, color: tokens.colorNeutralForeground1 },
  number: { color: tokens.colorNeutralForeground3, fontVariantNumeric: 'tabular-nums' },
  blocks: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalS, minWidth: 0 },
  // Plain text as written: its line breaks kept, a long word wrapped rather than widening the page.
  text: { margin: 0, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', color: tokens.colorNeutralForeground1 },
  heading: { ...typographyStyles.body1Strong, margin: 0, overflowWrap: 'anywhere' },
  list: { margin: 0, paddingInlineStart: tokens.spacingHorizontalXL },
  quote: {
    margin: 0,
    // Griffel flips left and right for a right-to-left page.
    paddingLeft: tokens.spacingHorizontalM,
    borderLeft: `${tokens.strokeWidthThick} solid ${tokens.colorBrandStroke2}`,
  },
  by: { ...typographyStyles.caption1, color: tokens.colorNeutralForeground3 },
  pairs: {
    display: 'grid',
    gridTemplateColumns: 'minmax(0, max-content) minmax(0, 1fr)',
    columnGap: tokens.spacingHorizontalL,
    rowGap: tokens.spacingVerticalXS,
    margin: 0,
    '& dt': { color: tokens.colorNeutralForeground3, overflowWrap: 'anywhere' },
    '& dd': { margin: 0, overflowWrap: 'anywhere', whiteSpace: 'pre-wrap' },
  },
  swatches: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: tokens.spacingHorizontalM,
    margin: 0,
    padding: 0,
    listStyleType: 'none',
  },
  swatch: { display: 'flex', alignItems: 'center', gap: tokens.spacingHorizontalS, minWidth: 0 },
  palette: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalS, minWidth: 0 },
  chip: {
    flexShrink: 0,
    width: '24px',
    height: '24px',
    borderRadius: tokens.borderRadiusMedium,
    border: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke1}`,
  },
  hex: { ...typographyStyles.caption1, color: tokens.colorNeutralForeground3, fontFamily: tokens.fontFamilyMonospace },
  note: { ...typographyStyles.caption1, margin: 0, color: tokens.colorNeutralForeground3 },
  raw: {
    margin: 0,
    padding: tokens.spacingHorizontalS,
    maxHeight: '320px',
    overflow: 'auto',
    whiteSpace: 'pre-wrap',
    overflowWrap: 'anywhere',
    fontFamily: tokens.fontFamilyMonospace,
    fontSize: tokens.fontSizeBase200,
    borderRadius: tokens.borderRadiusMedium,
    backgroundColor: tokens.colorNeutralBackground3,
  },
});

/** A heading level a document's parts may take. */
export type HeadingLevel = 2 | 3 | 4 | 5 | 6;

/** A heading of `level`, never deeper than h6. */
function Heading({ level, className, children }: { level: number; className: string; children: ReactNode }) {
  return createElement(`h${Math.min(6, Math.max(2, level))}`, { className, dir: 'auto' }, children);
}

/** One block, read-only. */
function BlockView({ block, headingLevel }: { block: Block; headingLevel: number }) {
  const s = useStyles();
  switch (block.type) {
    case 'heading':
      return (
        <Heading level={headingLevel} className={s.heading}>
          {block.text}
        </Heading>
      );
    case 'paragraph':
      return (
        <p className={s.text} dir="auto">
          {block.text}
        </p>
      );
    case 'list':
      return (
        <ul className={s.list}>
          {block.items.map((item, i) => (
            <li key={i} className={s.text} dir="auto">
              {item}
            </li>
          ))}
        </ul>
      );
    case 'quote':
      return (
        <figure className={s.quote}>
          <blockquote className={s.text} dir="auto">
            {block.text}
          </blockquote>
          {block.by && (
            <figcaption className={s.by} dir="auto">
              {`— ${block.by}`}
            </figcaption>
          )}
        </figure>
      );
    case 'pairs':
      return (
        <dl className={s.pairs}>
          {block.items.map((pair, i) => (
            <Fragment key={i}>
              <dt dir="auto">{pair.label}</dt>
              <dd dir="auto">{pair.value}</dd>
            </Fragment>
          ))}
        </dl>
      );
    case 'swatches':
      return (
        <div className={s.palette}>
          <ul className={s.swatches} aria-label="Colours">
            {block.items.map((swatch, i) => (
              <li key={i} className={s.swatch}>
                <span className={s.chip} style={{ backgroundColor: swatch.hex }} aria-hidden />
                <span className={s.text} dir="auto">
                  {swatch.name}
                </span>
                <span className={s.hex}>{swatch.hex}</span>
              </li>
            ))}
          </ul>
          <PaletteCheckNote check={checkPalette(block.items)} />
        </div>
      );
    case 'typography':
      return <FontPair heading={block.heading} body={block.body} />;
  }
}

/** A list of blocks, read-only; a block's own heading is one level below `headingLevel`'s section title. */
export function BrandBlocks({ blocks, headingLevel = 4 }: { blocks: readonly Block[]; headingLevel?: number }) {
  const s = useStyles();
  return (
    <div className={s.blocks}>
      {blocks.map((block, i) => (
        <BlockView key={i} block={block} headingLevel={headingLevel} />
      ))}
    </div>
  );
}

/** Says how many parts were left out because they couldn't be read. */
function Skipped({ count }: { count: number }) {
  const s = useStyles();
  if (count === 0) return null;
  return (
    <p className={s.note} role="note">
      {count === 1 ? '1 part couldn’t be shown.' : `${count} parts couldn’t be shown.`}
    </p>
  );
}

/** One section: its number and title as a heading of `headingLevel`, and its blocks below. */
export function BrandSection({ section, headingLevel = 3 }: { section: DisplaySection; headingLevel?: HeadingLevel }) {
  const s = useStyles();
  const label = section.number !== null ? `${section.number}. ${section.title}` : section.title;
  return (
    <section className={s.section} aria-label={label || undefined}>
      {section.title && (
        <Heading level={headingLevel} className={s.sectionTitle}>
          {section.number !== null && <span className={s.number}>{`${section.number}. `}</span>}
          {section.title}
        </Heading>
      )}
      {section.blocks.length === 0 ? (
        <p className={s.note}>Nothing in this section.</p>
      ) : (
        <BrandBlocks blocks={section.blocks} headingLevel={headingLevel + 1} />
      )}
      <Skipped count={section.skipped} />
    </section>
  );
}

/**
 * A document read with `display.ts` (a book's version, an analysis): its sections in order, a note of what couldn't be
 * read, and, when nothing could, the stored JSON as plain text, so the super-admin still sees what is there.
 */
export function BrandDocumentView({
  document,
  raw,
  headingLevel = 3,
  empty = 'Nothing here yet.',
}: {
  document: DisplayDocument;
  /** The stored value, shown as JSON when the document is unreadable. */
  raw?: unknown;
  headingLevel?: HeadingLevel;
  empty?: string;
}) {
  const s = useStyles();
  if (document.unreadable) {
    return (
      <div className={s.document}>
        <p className={s.note} role="note">
          This content is in a shape the page can’t show. Here it is as stored:
        </p>
        <pre className={s.raw}>{raw === undefined ? '' : JSON.stringify(raw, null, 2)}</pre>
      </div>
    );
  }
  if (document.sections.length === 0) return <p className={s.note}>{empty}</p>;
  return (
    <div className={s.document}>
      {document.sections.map((section, i) => (
        <BrandSection key={`${section.key ?? 'part'}-${i}`} section={section} headingLevel={headingLevel} />
      ))}
    </div>
  );
}

/** A version of a brand book as stored (`brand_book_versions.sections`), read-only. */
export function BrandBookView({ sections, headingLevel = 3 }: { sections: unknown; headingLevel?: HeadingLevel }) {
  return (
    <BrandDocumentView
      document={readBook(sections)}
      raw={sections}
      headingLevel={headingLevel}
      empty="This version has no sections."
    />
  );
}

/** Anything stored as blocks, such as an analysis (`brand_analyses.content`), read-only, whatever its shape. */
export function BrandContentView({ content, headingLevel = 3 }: { content: unknown; headingLevel?: HeadingLevel }) {
  return (
    <BrandDocumentView
      document={readDocument(content)}
      raw={content}
      headingLevel={headingLevel}
      empty="This has no content."
    />
  );
}

/** A book section's title from its key (`plan-90` → "90-day starter plan"), or the key itself for one it doesn't know. */
export function bookSectionTitle(key: string): string {
  return isBookSectionKey(key) ? sectionTitle(key) : key;
}
