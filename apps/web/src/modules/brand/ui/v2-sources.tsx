'use client';
// A test's *Scientific and research sources* (#617, founder's decision of 2026-12-07, ADR-0060): every reference's
// citation as plain text, linked when it has an https address, and the credit for items that aren't Xomoni's own in
// the same list. Each link opens in a new tab with `rel="nofollow noopener noreferrer"`. Shown at the bottom of every
// test page; nothing when a test lists no source.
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
    margin: 0,
    paddingLeft: tokens.spacingHorizontalXL,
    color: tokens.colorNeutralForeground2,
    fontSize: tokens.fontSizeBase200,
    overflowWrap: 'anywhere',
  },
});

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
            {credit.urls.map((url) => (
              <span key={url}>
                {' '}
                <Link href={url} {...SOURCE_LINK}>
                  {url}
                </Link>
              </span>
            ))}
          </li>
        )}
      </ul>
    </section>
  );
}
