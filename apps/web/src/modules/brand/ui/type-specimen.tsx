'use client';
// A brand's fonts shown in themselves (#566): each one a specimen drawn in its own self-hosted face (`fonts.ts`), with
// its name, a sample, its letters and figures, its kind and character, and why it fits when the book says. Used by the
// book, its versions and print view, the super-admin's view (all through `blocks.tsx`), the editor's live preview and
// the glance card. The family a style gets is `next/font`'s, looked up by a name of the list; every text is a React
// text node.
import { makeStyles, mergeClasses, tokens, typographyStyles } from '@fluentui/react-components';
import {
  BODY_SAMPLE,
  type BrandFontName,
  FONT_CATEGORIES,
  HEADING_SAMPLE,
  SPECIMEN_GLYPHS,
  brandFont,
  isBrandFontName,
} from '../domain/fonts';
import type { FontRole } from '../domain/book-editor';
import { fontFamilyOf } from './fonts';

const useStyles = makeStyles({
  pair: {
    display: 'grid',
    gridTemplateColumns: 'minmax(0, 1fr)',
    gap: tokens.spacingHorizontalL,
    margin: 0,
    padding: 0,
    listStyleType: 'none',
    '@media (min-width: 640px)': { gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' },
  },
  specimen: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalXS,
    margin: 0,
    padding: tokens.spacingHorizontalL,
    border: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
    borderRadius: tokens.borderRadiusLarge,
    backgroundColor: tokens.colorNeutralBackground1,
    minWidth: 0,
    breakInside: 'avoid',
  },
  compact: { padding: tokens.spacingHorizontalM, gap: '2px' },
  role: {
    ...typographyStyles.caption1Strong,
    margin: 0,
    textTransform: 'uppercase',
    letterSpacing: '0.06em',
    color: tokens.colorNeutralForeground3,
  },
  name: {
    margin: 0,
    fontSize: '28px',
    lineHeight: '36px',
    color: tokens.colorNeutralForeground1,
    overflowWrap: 'anywhere',
  },
  nameCompact: { fontSize: '20px', lineHeight: '28px' },
  headingSample: { margin: 0, fontSize: '20px', lineHeight: '28px', fontWeight: 700, overflowWrap: 'anywhere' },
  bodySample: { margin: 0, fontSize: '16px', lineHeight: '24px', overflowWrap: 'anywhere' },
  glyphs: {
    margin: 0,
    fontSize: '16px',
    lineHeight: '24px',
    color: tokens.colorNeutralForeground2,
    overflowWrap: 'anywhere',
  },
  meta: { ...typographyStyles.caption1, margin: 0, color: tokens.colorNeutralForeground3 },
  why: { margin: 0, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', color: tokens.colorNeutralForeground1 },
});

/** Each role's words: the specimen's label and its accessible name. */
export const ROLE_NAMES: Readonly<Record<FontRole, string>> = { heading: 'Headings', body: 'Body text' };

/** The accessible name of a font's specimen: `Heading font: Fraunces`. */
export const specimenName = (role: FontRole, font: BrandFontName) =>
  `${role === 'heading' ? 'Heading' : 'Body'} font: ${font}`;

/**
 * One font's specimen, drawn in the font itself: its role, its name, a sample, its letters, kind and why it fits.
 * Nothing for a name outside the list (a draft the editor can't save yet): no stored name ever reaches a style.
 */
export function FontSpecimen({
  role,
  font,
  why,
  compact = false,
}: {
  role: FontRole;
  font: BrandFontName;
  /** Why it fits the brand, as the book says; none for the editor's preview. */
  why?: string | undefined;
  /** A smaller specimen, for the glance card: no sample sentence, letters or character. */
  compact?: boolean;
}) {
  const s = useStyles();
  if (!isBrandFontName(font)) return null;
  const family = { fontFamily: fontFamilyOf(font) };
  const about = brandFont(font);
  const kind = FONT_CATEGORIES.find((category) => category.key === about.category)?.name ?? '';
  return (
    <figure className={mergeClasses(s.specimen, compact && s.compact)} aria-label={specimenName(role, font)}>
      <p className={s.role}>{ROLE_NAMES[role]}</p>
      <p className={mergeClasses(s.name, compact && s.nameCompact)} style={family}>
        {font}
      </p>
      {!compact && (
        <>
          <p className={role === 'heading' ? s.headingSample : s.bodySample} style={family}>
            {role === 'heading' ? HEADING_SAMPLE : BODY_SAMPLE}
          </p>
          <p className={s.glyphs} style={family} aria-hidden>
            {SPECIMEN_GLYPHS}
          </p>
          <p className={s.meta}>{`${kind} · ${about.character}`}</p>
        </>
      )}
      {why && !compact && (
        <p className={s.why} dir="auto">
          {why}
        </p>
      )}
    </figure>
  );
}

/** A heading font and a body font, side by side on a wide screen and one above the other on a phone. */
export function FontPair({
  heading,
  body,
  compact = false,
}: {
  heading: { font: BrandFontName; why?: string | undefined };
  body: { font: BrandFontName; why?: string | undefined };
  compact?: boolean;
}) {
  const s = useStyles();
  return (
    <ul className={s.pair} aria-label="Fonts">
      <li>
        <FontSpecimen role="heading" font={heading.font} why={heading.why} compact={compact} />
      </li>
      <li>
        <FontSpecimen role="body" font={body.font} why={body.why} compact={compact} />
      </li>
    </ul>
  );
}
