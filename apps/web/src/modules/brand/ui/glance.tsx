'use client';
// Your brand at a glance (#566): one card with what the person's brand book settles, read from its current version.
// Their primary archetype, their personality in a line, their goal and the first step of their 90-day plan; their
// palette with its contrast check (a failing pair said calmly, with where to see the suggestion); and their two fonts
// as specimens drawn in themselves. A part the book doesn't hold is left out. Shown on My Brand Book's overview once
// the book is ready, and made to sit on the roadmap home (#565). Every text is a React text node; a colour reaches a
// style only as #RRGGBB, a font only as one of the list.
import { makeStyles, tokens, typographyStyles } from '@fluentui/react-components';
import { CheckmarkCircle16Regular, Warning16Regular } from '@fluentui/react-icons';
import { ButtonLink, TextLink } from '@/shared/ui/links';
import { HEX_COLOUR } from '../domain/blocks';
import { AA_TEXT_CONTRAST, type PaletteCheck, formatRatio } from '../domain/contrast';
import type { BrandGlance } from '../domain/glance';
import { BRAND_ROUTES } from '../domain/routes';
import { useBrandStyles } from './brand-page';
import { sectionAnchor } from './book-reader';
import { FontPair } from './type-specimen';

/** Where the book's visual direction is, with its palette's full check. */
export const VISUAL_SECTION_HREF = `${BRAND_ROUTES.book}#${sectionAnchor('visual')}`;

/** The editor, opened on the visual direction. */
export const EDIT_VISUAL_HREF = `${BRAND_ROUTES.bookEdit}?section=visual`;

const useStyles = makeStyles({
  layout: {
    display: 'grid',
    gridTemplateColumns: 'minmax(0, 1fr)',
    gap: tokens.spacingHorizontalXL,
    '@media (min-width: 720px)': { gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)' },
  },
  facts: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalM, margin: 0, minWidth: 0 },
  fact: { display: 'flex', flexDirection: 'column', gap: '2px', minWidth: 0 },
  label: { ...typographyStyles.caption1Strong, color: tokens.colorNeutralForeground3 },
  value: { margin: 0, color: tokens.colorNeutralForeground1, overflowWrap: 'anywhere', whiteSpace: 'pre-wrap' },
  archetype: { ...typographyStyles.subtitle1, margin: 0, color: tokens.colorNeutralForeground1 },
  part: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalS, minWidth: 0 },
  partTitle: { ...typographyStyles.body1Strong, margin: 0, color: tokens.colorNeutralForeground1 },
  swatches: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: tokens.spacingHorizontalS,
    margin: 0,
    padding: 0,
    listStyleType: 'none',
  },
  swatch: { display: 'flex', flexDirection: 'column', gap: '2px', width: '72px', minWidth: 0 },
  chip: {
    height: '40px',
    borderRadius: tokens.borderRadiusMedium,
    border: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke1}`,
  },
  swatchName: { ...typographyStyles.caption1, color: tokens.colorNeutralForeground1, overflowWrap: 'anywhere' },
  hex: { ...typographyStyles.caption2, color: tokens.colorNeutralForeground3, fontFamily: tokens.fontFamilyMonospace },
  check: {
    display: 'flex',
    alignItems: 'flex-start',
    gap: tokens.spacingHorizontalXS,
    margin: 0,
    ...typographyStyles.caption1,
    color: tokens.colorNeutralForeground2,
  },
  pass: { flexShrink: 0, marginTop: '1px', color: tokens.colorPaletteGreenForeground1 },
  warn: { flexShrink: 0, marginTop: '1px', color: tokens.colorPaletteDarkOrangeForeground1 },
});

/** The palette's check in a line: the ratio when it reads, and when it doesn't, the ratio and where to see the fix. */
function GlanceCheck({ check }: { check: PaletteCheck }) {
  const s = useStyles();
  if (check.passes)
    return (
      <p className={s.check} role="note">
        <CheckmarkCircle16Regular className={s.pass} aria-hidden />
        <span>{`Text on background: ${formatRatio(check.ratio)}, easy to read.`}</span>
      </p>
    );
  return (
    <p className={s.check} role="note">
      <Warning16Regular className={s.warn} aria-hidden />
      <span>
        {`Contrast to check: ${check.text.name} on ${check.background.name} is ${formatRatio(check.ratio)}, under the ${String(AA_TEXT_CONTRAST)}:1 body text needs. `}
        <TextLink href={VISUAL_SECTION_HREF}>See the suggestion</TextLink>
      </span>
    </p>
  );
}

/** One fact of the card: its label and its value. */
function Fact({ label, value, strong = false }: { label: string; value: string | null; strong?: boolean }) {
  const s = useStyles();
  if (value === null) return null;
  return (
    <div className={s.fact}>
      <dt className={s.label}>{label}</dt>
      <dd className={strong ? s.archetype : s.value} dir="auto">
        {value}
      </dd>
    </div>
  );
}

/** Your brand at a glance, from the person's book: shown only with something to show. */
export function BrandGlanceCard({ glance }: { glance: BrandGlance }) {
  const b = useBrandStyles();
  const s = useStyles();
  const hasFacts = [glance.primaryArchetype, glance.personality, glance.goal, glance.firstStep].some(
    (fact) => fact !== null,
  );
  return (
    <section className={b.card} aria-labelledby="brand-glance-title">
      <h2 id="brand-glance-title" className={b.subtitle}>
        Your brand at a glance
      </h2>
      <p className={b.muted}>From your brand book, as you last saved it. Brand insight, not a diagnosis.</p>
      <div className={s.layout}>
        {hasFacts && (
          <dl className={s.facts}>
            <Fact label="Primary archetype" value={glance.primaryArchetype} strong />
            <Fact label="Personality" value={glance.personality} />
            <Fact label="Your goal" value={glance.goal} />
            <Fact label="First step of your 90-day plan" value={glance.firstStep} />
          </dl>
        )}
        <div className={s.facts}>
          {glance.palette.length > 0 && (
            <div className={s.part}>
              <h3 className={s.partTitle}>Palette</h3>
              <ul className={s.swatches} aria-label="Your palette">
                {glance.palette.map((colour, i) => (
                  <li key={i} className={s.swatch}>
                    <span
                      className={s.chip}
                      style={HEX_COLOUR.test(colour.hex) ? { backgroundColor: colour.hex } : undefined}
                      aria-hidden
                    />
                    <span className={s.swatchName} dir="auto">
                      {colour.name}
                    </span>
                    <span className={s.hex}>{colour.hex}</span>
                  </li>
                ))}
              </ul>
              {glance.paletteCheck && <GlanceCheck check={glance.paletteCheck} />}
            </div>
          )}
          {glance.fonts && (
            <div className={s.part}>
              <h3 className={s.partTitle}>Fonts</h3>
              <FontPair heading={{ font: glance.fonts.heading }} body={{ font: glance.fonts.body }} compact />
            </div>
          )}
        </div>
      </div>
      <div className={b.row}>
        <ButtonLink href={BRAND_ROUTES.book} appearance="secondary">
          Open your brand book
        </ButtonLink>
        <ButtonLink href={EDIT_VISUAL_HREF} appearance="subtle">
          Edit your colours and fonts
        </ButtonLink>
      </div>
    </section>
  );
}
