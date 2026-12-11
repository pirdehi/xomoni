'use client';

import { makeStyles, tokens, typographyStyles } from '@fluentui/react-components';
import { Open12Regular } from '@fluentui/react-icons';
import { Fragment, useEffect, useMemo, type ReactNode } from 'react';
import {
  REPOSITORY_BLOB,
  parseMarkdown,
  plainText,
  tableOfContents,
  type Block,
  type Inline,
  type ListBlock,
} from '../domain/markdown';
import { TECHNICAL_DOC_PATH } from '../domain/technical-doc';
import { ConsolePage } from './page-frame';

/** Below this width the contents sit above the document instead of beside it. */
const NARROW = '@media (max-width: 1099px)';

const MONO = 'var(--font-geist-mono), ui-monospace, SFMono-Regular, Menlo, monospace';

const useStyles = makeStyles({
  layout: {
    display: 'grid',
    gridTemplateColumns: 'minmax(0, 1fr) 260px',
    gap: tokens.spacingHorizontalXXXL,
    alignItems: 'start',
    [NARROW]: { gridTemplateColumns: 'minmax(0, 1fr)' },
  },
  article: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalM,
    minWidth: 0,
    maxWidth: '920px',
    color: tokens.colorNeutralForeground1,
    [NARROW]: { gridRow: 2 },
  },
  aside: {
    position: 'sticky',
    top: '80px',
    maxHeight: 'calc(100vh - 104px)',
    overflowY: 'auto',
    padding: tokens.spacingHorizontalL,
    borderRadius: tokens.borderRadiusLarge,
    border: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
    backgroundColor: tokens.colorNeutralBackground1,
    [NARROW]: { position: 'static', maxHeight: 'none', gridRow: 1 },
  },
  tocTitle: { ...typographyStyles.subtitle2, margin: `0 0 ${tokens.spacingVerticalS}` },
  toc: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalXS,
    margin: 0,
    padding: 0,
    listStyle: 'none',
    fontSize: tokens.fontSizeBase200,
  },
  tocSub: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalXXS,
    margin: `${tokens.spacingVerticalXXS} 0 0`,
    paddingInlineStart: tokens.spacingHorizontalM,
    listStyle: 'none',
  },
  link: {
    color: tokens.colorBrandForegroundLink,
    textDecorationLine: 'underline',
    overflowWrap: 'anywhere',
    ':hover': { textDecorationLine: 'none' },
    ':focus-visible': { outline: `${tokens.strokeWidthThick} solid ${tokens.colorStrokeFocus2}`, outlineOffset: '2px' },
  },
  tocLink: {
    color: tokens.colorNeutralForeground2,
    textDecorationLine: 'none',
    ':hover': { color: tokens.colorBrandForegroundLink, textDecorationLine: 'underline' },
    ':focus-visible': { outline: `${tokens.strokeWidthThick} solid ${tokens.colorStrokeFocus2}`, outlineOffset: '2px' },
  },
  external: { marginInlineStart: tokens.spacingHorizontalXXS, verticalAlign: 'middle' },
  h2: {
    ...typographyStyles.title3,
    margin: `${tokens.spacingVerticalXXL} 0 0`,
    paddingBottom: tokens.spacingVerticalS,
    borderBottom: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
    scrollMarginTop: '72px',
  },
  h3: { ...typographyStyles.subtitle1, margin: `${tokens.spacingVerticalL} 0 0`, scrollMarginTop: '72px' },
  h4: { ...typographyStyles.subtitle2, margin: `${tokens.spacingVerticalS} 0 0`, scrollMarginTop: '72px' },
  p: { margin: 0, lineHeight: tokens.lineHeightBase400, fontSize: tokens.fontSizeBase400, maxWidth: '80ch' },
  list: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalXS,
    margin: 0,
    paddingInlineStart: tokens.spacingHorizontalXXL,
    lineHeight: tokens.lineHeightBase400,
    fontSize: tokens.fontSizeBase400,
    maxWidth: '80ch',
  },
  nested: { marginTop: tokens.spacingVerticalXS },
  tableWrap: {
    maxWidth: '100%',
    overflowX: 'auto',
    borderRadius: tokens.borderRadiusMedium,
    border: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
    ':focus-visible': { outline: `${tokens.strokeWidthThick} solid ${tokens.colorStrokeFocus2}`, outlineOffset: '2px' },
  },
  table: { width: '100%', borderCollapse: 'collapse', fontSize: tokens.fontSizeBase300 },
  th: {
    textAlign: 'start',
    verticalAlign: 'bottom',
    padding: `${tokens.spacingVerticalS} ${tokens.spacingHorizontalM}`,
    backgroundColor: tokens.colorNeutralBackground3,
    fontWeight: tokens.fontWeightSemibold,
    borderBottom: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke1}`,
  },
  td: {
    verticalAlign: 'top',
    padding: `${tokens.spacingVerticalS} ${tokens.spacingHorizontalM}`,
    borderTop: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
    minWidth: '96px',
    backgroundColor: tokens.colorNeutralBackground1,
  },
  pre: {
    margin: 0,
    padding: tokens.spacingHorizontalL,
    overflowX: 'auto',
    borderRadius: tokens.borderRadiusMedium,
    border: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
    backgroundColor: tokens.colorNeutralBackground3,
    color: tokens.colorNeutralForeground1,
    fontFamily: MONO,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase300,
    ':focus-visible': { outline: `${tokens.strokeWidthThick} solid ${tokens.colorStrokeFocus2}`, outlineOffset: '2px' },
  },
  code: {
    fontFamily: MONO,
    fontSize: '0.9em',
    padding: `0 ${tokens.spacingHorizontalXXS}`,
    borderRadius: tokens.borderRadiusSmall,
    backgroundColor: tokens.colorNeutralBackground3,
    overflowWrap: 'anywhere',
  },
  quote: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalS,
    margin: 0,
    padding: `${tokens.spacingVerticalM} ${tokens.spacingHorizontalL}`,
    borderInlineStartWidth: tokens.strokeWidthThickest,
    borderInlineStartStyle: 'solid',
    borderInlineStartColor: tokens.colorBrandStroke1,
    borderRadius: tokens.borderRadiusMedium,
    backgroundColor: tokens.colorBrandBackground2,
  },
  rule: {
    width: '100%',
    margin: `${tokens.spacingVerticalL} 0`,
    border: 0,
    borderTop: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
  },
});

/** Scrolls to the heading the address names once the streamed page is in, as a browser does for a whole page. */
function anchored(hash: string): HTMLElement | null {
  if (hash.length < 2) return null;
  try {
    return document.getElementById(decodeURIComponent(hash.slice(1)));
  } catch {
    return null;
  }
}

/** Inline content as React: code, bold, and links that open GitHub or the web in a new tab. */
function Inlines({ content }: { content: readonly Inline[] }) {
  const s = useStyles();
  return (
    <>
      {content.map((part, index) => {
        switch (part.kind) {
          case 'text':
            return <Fragment key={index}>{part.text}</Fragment>;
          case 'code':
            return (
              <code key={index} className={s.code}>
                {part.text}
              </code>
            );
          case 'strong':
            return (
              <strong key={index}>
                <Inlines content={part.children} />
              </strong>
            );
          case 'link':
            if (part.href.kind === 'anchor')
              return (
                <a key={index} href={`#${part.href.id}`} className={s.link}>
                  <Inlines content={part.children} />
                </a>
              );
            if (part.href.kind === 'external')
              return (
                <a key={index} href={part.href.url} target="_blank" rel="noopener noreferrer" className={s.link}>
                  <Inlines content={part.children} />
                  <Open12Regular className={s.external} aria-label="(opens in a new tab)" />
                </a>
              );
            return (
              <Fragment key={index}>
                <Inlines content={part.children} />
              </Fragment>
            );
        }
      })}
    </>
  );
}

/** A list, with its nested lists inside their items. */
function List({ list, nested = false }: { list: ListBlock; nested?: boolean }) {
  const s = useStyles();
  const items = list.items.map((item, index) => (
    <li key={index}>
      <Inlines content={item.content} />
      {item.children && <List list={item.children} nested />}
    </li>
  ));
  const className = nested ? `${s.list} ${s.nested}` : s.list;
  return list.ordered ? <ol className={className}>{items}</ol> : <ul className={className}>{items}</ul>;
}

/** The document's blocks, the first title left out: the page's own heading says it. */
function Blocks({ blocks }: { blocks: readonly Block[] }) {
  const s = useStyles();
  return (
    <>
      {blocks.map((block, index): ReactNode => {
        switch (block.kind) {
          case 'heading': {
            const content = <Inlines content={block.content} />;
            if (block.level <= 2)
              return (
                <h2 key={index} id={block.id} className={s.h2}>
                  {content}
                </h2>
              );
            if (block.level === 3)
              return (
                <h3 key={index} id={block.id} className={s.h3}>
                  {content}
                </h3>
              );
            return (
              <h4 key={index} id={block.id} className={s.h4}>
                {content}
              </h4>
            );
          }
          case 'paragraph':
            return (
              <p key={index} className={s.p}>
                <Inlines content={block.content} />
              </p>
            );
          case 'list':
            return <List key={index} list={block} />;
          case 'table': {
            const name = block.header.map((cell) => plainText(cell)).join(', ');
            return (
              <div key={index} className={s.tableWrap} role="region" aria-label={`Table: ${name}`} tabIndex={0}>
                <table className={s.table}>
                  <thead>
                    <tr>
                      {block.header.map((cell, column) => (
                        <th key={column} scope="col" className={s.th}>
                          <Inlines content={cell} />
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {block.rows.map((row, rowIndex) => (
                      <tr key={rowIndex}>
                        {row.map((cell, column) => (
                          <td key={column} className={s.td}>
                            <Inlines content={cell} />
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
          }
          case 'code':
            return (
              <pre
                key={index}
                className={s.pre}
                tabIndex={0}
                aria-label={block.lang ? `Code: ${block.lang}` : 'Code'}
                data-lang={block.lang || undefined}
              >
                <code>{block.text}</code>
              </pre>
            );
          case 'quote':
            return (
              <blockquote key={index} className={s.quote}>
                <Blocks blocks={block.blocks} />
              </blockquote>
            );
          case 'rule':
            return <hr key={index} className={s.rule} />;
        }
      })}
    </>
  );
}

/**
 * The project's technical document in the console (#646): `docs/TECHNICAL.md`, the same text a developer reads on
 * GitHub, drawn as the console's own blocks, never as HTML. Its contents sit beside it (above it on a narrow screen),
 * its anchors are GitHub's, and its relative links open the repository's files on GitHub in a new tab.
 */
export function TechnicalDoc({ markdown }: { markdown: string }) {
  const s = useStyles();
  const { body, toc } = useMemo(() => {
    const blocks = parseMarkdown(markdown, TECHNICAL_DOC_PATH);
    const rest = blocks[0]?.kind === 'heading' && blocks[0].level === 1 ? blocks.slice(1) : blocks;
    return { body: rest, toc: tableOfContents(rest) };
  }, [markdown]);
  useEffect(() => {
    // On load, the section the address names. Later, on every change of the anchor (Back and Forward between sections
    // only fire hashchange): the section, or the top of the page once the address has no anchor left.
    anchored(window.location.hash)?.scrollIntoView();
    const follow = () => {
      const target = anchored(window.location.hash);
      if (target) target.scrollIntoView();
      else if (window.location.hash.length < 2) window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', follow);
    return () => window.removeEventListener('hashchange', follow);
  }, []);

  return (
    <ConsolePage
      title="Technical doc"
      description={
        <>
          {'For developers: how Xomoni is built, layer by layer. The same text as '}
          <a
            href={`${REPOSITORY_BLOB}${TECHNICAL_DOC_PATH}`}
            target="_blank"
            rel="noopener noreferrer"
            className={s.link}
          >
            {TECHNICAL_DOC_PATH}
            <Open12Regular className={s.external} aria-label="(opens in a new tab)" />
          </a>
          {' in the repository, where it is kept up to date.'}
        </>
      }
    >
      <div className={s.layout}>
        <article className={s.article} aria-label="Technical doc">
          <Blocks blocks={body} />
        </article>
        {toc.length > 0 && (
          <nav className={s.aside} aria-labelledby="technical-doc-contents">
            <h2 id="technical-doc-contents" className={s.tocTitle}>
              Contents
            </h2>
            <ol className={s.toc}>
              {toc.map((entry) => (
                <li key={entry.id}>
                  <a href={`#${entry.id}`} className={s.tocLink}>
                    {entry.text}
                  </a>
                  {entry.children.length > 0 && (
                    <ol className={s.tocSub}>
                      {entry.children.map((child) => (
                        <li key={child.id}>
                          <a href={`#${child.id}`} className={s.tocLink}>
                            {child.text}
                          </a>
                        </li>
                      ))}
                    </ol>
                  )}
                </li>
              ))}
            </ol>
          </nav>
        )}
      </div>
    </ConsolePage>
  );
}
