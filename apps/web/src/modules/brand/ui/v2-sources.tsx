'use client';
// A test's *Scientific and research sources* (#617, founder's decision of 2026-12-07, ADR-0060): a bulleted list,
// every reference's citation as plain text, the citation itself the link when it has an https address, and the credit
// for items that aren't Xomoni's own last, its links named by their site rather than shown as bare addresses. Each link
// opens in a new tab with `rel="nofollow noopener noreferrer"`. Shown at the bottom of every test page; nothing when a
// test lists no source.
import { Link, makeStyles, tokens } from '@fluentui/react-components';
import { useId } from 'react';
import type { PublicInstrumentV2 } from '../domain/instrument-v2';
import { V2_WORDS } from './v2-content';

const useStyles = makeStyles({
  section: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalS,
    paddingTop: tokens.spacingVerticalL,
    borderTop: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
  },
  title: { margin: 0, fontSize: tokens.fontSizeBase300, color: tokens.colorNeutralForeground1 },
  list: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalXS,
    margin: 0,
    paddingLeft: tokens.spacingHorizontalXL,
    listStyleType: 'disc',
    listStylePosition: 'outside',
    color: tokens.colorNeutralForeground2,
    fontSize: tokens.fontSizeBase200,
    overflowWrap: 'anywhere',
  },
});

/** A credit link's words: its site, without `www.` (`doi.org`, `ipip.ori.org`); the address when it isn't one. */
export function siteOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

/** The attributes every source's link has. */
export const SOURCE_LINK = { target: '_blank', rel: 'nofollow noopener noreferrer' } as const;

/** The sources list of `test`. */
export function SourcesList({ test }: { test: Pick<PublicInstrumentV2, 'references' | 'attribution'> }) {
  const s = useStyles();
  const titleId = useId();
  const credit = test.attribution;
  if (test.references.length === 0 && !credit) return null;
  return (
    <section className={s.section} aria-labelledby={titleId}>
      <h2 id={titleId} className={s.title}>
        {V2_WORDS.sourcesTitle}
      </h2>
      <ul className={s.list}>
        {test.references.map((reference) => (
          <li key={`${reference.cite}|${reference.url}`}>
            {reference.url ? (
              <Link href={reference.url} {...SOURCE_LINK}>
                {reference.cite}
              </Link>
            ) : (
              reference.cite
            )}
          </li>
        ))}
        {credit && (
          <li>
            {credit.text}
            {credit.urls.length > 0 && ' Links: '}
            {credit.urls.map((url, index) => (
              <span key={url}>
                {index > 0 && ', '}
                <Link href={url} {...SOURCE_LINK} title={url}>
                  {siteOf(url)}
                </Link>
              </span>
            ))}
            {credit.urls.length > 0 && '.'}
          </li>
        )}
      </ul>
    </section>
  );
}
