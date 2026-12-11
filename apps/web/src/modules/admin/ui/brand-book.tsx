'use client';

import {
  Badge,
  Button,
  Radio,
  RadioGroup,
  makeStyles,
  mergeClasses,
  tokens,
  typographyStyles,
} from '@fluentui/react-components';
import { ArrowDownload16Regular, Copy16Regular, Open12Regular } from '@fluentui/react-icons';
import Image from 'next/image';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import {
  BOOK_SECTIONS,
  GROUNDS,
  GROUND_COLOURS,
  GROUND_LABELS,
  INTERFACE_COLOURS,
  LOGO_COLOURS,
  LOGO_PACK_URL,
  LOGO_RULES,
  LOGO_VERSIONS,
  MARK_ASPECT,
  MARK_FILE,
  MARK_SIZES,
  OPEN_DECISIONS,
  TYPEFACES,
  UPCOMING_PARTS,
  brandBookPath,
  contrastNote,
  logoSrc,
  parseGround,
  rgbText,
  type BrandColour,
  type Ground,
} from '../domain/brand-book';
import { TYPEFACE_FAMILIES } from './brand-book-fonts';
import { ConsolePage } from './page-frame';

const useStyles = makeStyles({
  contents: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: tokens.spacingHorizontalL,
    margin: 0,
    padding: 0,
    listStyle: 'none',
  },
  link: {
    color: tokens.colorBrandForegroundLink,
    textDecorationLine: 'underline',
    ':hover': { textDecorationLine: 'none' },
    ':focus-visible': { outline: `${tokens.strokeWidthThick} solid ${tokens.colorStrokeFocus2}`, outlineOffset: '2px' },
  },
  external: { marginInlineStart: tokens.spacingHorizontalXXS, verticalAlign: 'middle' },
  section: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalL, scrollMarginTop: '72px' },
  h2: { ...typographyStyles.subtitle1, margin: 0, color: tokens.colorNeutralForeground1 },
  h3: { ...typographyStyles.subtitle2, margin: 0, color: tokens.colorNeutralForeground1 },
  text: { margin: 0, maxWidth: '72ch', color: tokens.colorNeutralForeground2 },
  grid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 260px), 1fr))',
    gap: tokens.spacingHorizontalL,
    margin: 0,
    padding: 0,
    listStyle: 'none',
  },
  card: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalS,
    minWidth: 0,
    margin: 0,
    padding: tokens.spacingHorizontalL,
    borderRadius: tokens.borderRadiusLarge,
    border: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
    backgroundColor: tokens.colorNeutralBackground1,
  },
  stage: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    height: '168px',
    padding: tokens.spacingHorizontalXL,
    borderRadius: tokens.borderRadiusMedium,
    border: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
    // The picture's name, shown when its file can't load, in the colour that reads on this ground.
    fontSize: tokens.fontSizeBase200,
  },
  logo: { display: 'block', maxWidth: '100%', maxHeight: '100%' },
  tall: { width: 'auto', height: '100%' },
  wide: { width: '100%', height: 'auto' },
  small: { display: 'block', width: 'auto' },
  name: { margin: 0, fontWeight: tokens.fontWeightSemibold, color: tokens.colorNeutralForeground1 },
  note: { margin: 0, color: tokens.colorNeutralForeground2, fontSize: tokens.fontSizeBase200 },
  sizes: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'flex-end',
    gap: tokens.spacingHorizontalXXL,
    margin: 0,
    padding: 0,
    listStyle: 'none',
  },
  size: { display: 'flex', flexDirection: 'column', alignItems: 'center', gap: tokens.spacingVerticalXS },
  swatch: {
    height: '72px',
    borderRadius: tokens.borderRadiusMedium,
    border: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke1}`,
  },
  values: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: tokens.spacingHorizontalS, margin: 0 },
  code: { fontFamily: "ui-monospace, 'SF Mono', Menlo, Consolas, monospace", color: tokens.colorNeutralForeground1 },
  said: { margin: 0, minHeight: '20px', color: tokens.colorNeutralForeground2 },
  // 32 px: Gloock, Sky material's display face, is never drawn smaller (ADR-0064).
  specimen: {
    margin: 0,
    fontSize: '32px',
    lineHeight: '40px',
    color: tokens.colorNeutralForeground1,
    overflowWrap: 'anywhere',
  },
  list: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalS,
    margin: 0,
    paddingInlineStart: tokens.spacingHorizontalXL,
    maxWidth: '72ch',
    color: tokens.colorNeutralForeground1,
  },
  upcoming: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: tokens.spacingHorizontalS },
});

/** The height, in pixels, a logo's file is asked at; the page's styles then fit it to its card. */
const LOGO_HEIGHT = 120;

/** What the last *Copy* did: the value copied, or the value the browser refused to copy. */
type Said = { readonly copied: string } | { readonly refused: string } | null;

/** A section of the book: its heading, with the anchor the contents link to, and its content. */
function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  const s = useStyles();
  return (
    <section id={id} aria-labelledby={`${id}-title`} className={s.section}>
      <h2 id={`${id}-title`} className={s.h2}>
        {title}
      </h2>
      {children}
    </section>
  );
}

/** A group of colours: each with its swatch, name, values, role, how it reads on white and on ink, and *Copy*. */
function Colours({
  title,
  colours,
  onCopy,
}: {
  title: string;
  colours: readonly BrandColour[];
  onCopy: (hex: string) => void;
}) {
  const s = useStyles();
  return (
    <>
      <h3 className={s.h3}>{title}</h3>
      <ul className={s.grid} aria-label={title}>
        {colours.map((colour) => (
          <li key={colour.hex} className={s.card}>
            <div className={s.swatch} style={{ backgroundColor: colour.hex }} aria-hidden />
            <p className={s.name}>{colour.name}</p>
            <p className={s.values}>
              <code className={s.code}>{colour.hex}</code>
              <code className={s.code}>{rgbText(colour.hex)}</code>
            </p>
            <p className={s.note}>{colour.role}</p>
            <p className={s.note}>{`On white ${contrastNote(colour.hex, GROUND_COLOURS.light)}.`}</p>
            <p className={s.note}>{`On ink ${contrastNote(colour.hex, GROUND_COLOURS.dark)}.`}</p>
            <div>
              <Button
                size="small"
                icon={<Copy16Regular />}
                aria-label={`Copy ${colour.hex}, ${colour.name}`}
                onClick={() => onCopy(colour.hex)}
              >
                Copy
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}

/**
 * Xomoni's own brand book in the console (#599): the visual identity decided so far, for the people who make things
 * in Xomoni's name. The logo in each version on a light or a dark ground (the ground is in the address, `?ground=dark`,
 * so a link and a reload keep it), each with its SVG to download; the logo's and the interface's colours with their
 * values, how each reads on white and on ink, and *Copy*; the typefaces in use, each drawn in itself; the logo's rules;
 * what is still to decide; and the parts not written yet, named so the page says what is missing. Everything on it is
 * already public in the repository; only a super-admin sees the page, as every console page.
 */
export function BrandBook() {
  const s = useStyles();
  const router = useRouter();
  const ground = parseGround(useSearchParams().get('ground'));
  const [said, setSaid] = useState<Said>(null);

  const copy = (hex: string) => {
    const refuse = () => setSaid({ refused: hex });
    try {
      navigator.clipboard.writeText(hex).then(() => setSaid({ copied: hex }), refuse);
    } catch {
      refuse();
    }
  };

  return (
    <ConsolePage
      title="Brand book"
      description="Xomoni’s own visual identity: the logo, the colours, the typefaces and the rules decided so far. It grows as each part is decided."
    >
      <nav aria-label="On this page">
        <ul className={s.contents}>
          {BOOK_SECTIONS.map((section) => (
            <li key={section.id}>
              <a href={`#${section.id}`} className={s.link}>
                {section.title}
              </a>
            </li>
          ))}
        </ul>
      </nav>

      <Section id="logo" title="Logo">
        <p className={s.text}>
          An X drawn as a chromosome with a dot above it, so it also reads as a person with raised arms, in four
          colours. The logotype is the mark, standing for the X, followed by the letters omoni.
        </p>
        <RadioGroup
          layout="horizontal"
          aria-label="Ground"
          value={ground}
          onChange={(_, data) => router.push(brandBookPath(parseGround(data.value)), { scroll: false })}
        >
          {GROUNDS.map((each) => (
            <Radio key={each} value={each} label={GROUND_LABELS[each]} />
          ))}
        </RadioGroup>
        <ul className={s.grid} aria-label={`The logo on a ${ground} ground`}>
          {LOGO_VERSIONS[ground].map((version) => (
            <li key={version.file} className={s.card}>
              <LogoStage ground={ground}>
                <Image
                  src={logoSrc(version.file)}
                  alt={`Xomoni ${version.label.toLowerCase()}`}
                  width={Math.round(LOGO_HEIGHT * version.aspect)}
                  height={LOGO_HEIGHT}
                  unoptimized
                  loading="eager"
                  className={mergeClasses(s.logo, version.aspect > 1 ? s.wide : s.tall)}
                />
              </LogoStage>
              <p className={s.name}>{version.label}</p>
              <p className={s.note}>{version.use}</p>
              <div>
                <a
                  href={logoSrc(version.file)}
                  download={version.file}
                  className={s.link}
                  aria-label={`Download SVG: ${version.label}`}
                >
                  <ArrowDownload16Regular aria-hidden /> Download SVG
                </a>
              </div>
            </li>
          ))}
        </ul>
        <p className={s.text}>
          <a href={LOGO_PACK_URL} target="_blank" rel="noopener noreferrer" className={s.link}>
            The whole pack on GitHub: SVG, PNG and PDF
            <Open12Regular className={s.external} aria-label="(opens in a new tab)" />
          </a>
        </p>
        <h3 className={s.h3}>When it is small</h3>
        <ul className={s.sizes} aria-label="The mark at small sizes">
          {MARK_SIZES.map((size) => (
            <li key={size} className={s.size}>
              <Image
                src={logoSrc(MARK_FILE)}
                alt={`The mark at ${size} pixels`}
                width={Math.round(size * MARK_ASPECT)}
                height={size}
                unoptimized
                className={s.small}
              />
              <span className={s.note}>{`${size} px`}</span>
            </li>
          ))}
        </ul>
      </Section>

      <Section id="colours" title="Colours">
        <p className={s.said} role="status">
          {said && 'copied' in said ? `Copied ${said.copied}.` : ''}
        </p>
        {said && 'refused' in said && (
          <p className={s.said} role="alert">
            {`The browser didn’t allow copying. Select ${said.refused} and copy it yourself.`}
          </p>
        )}
        <Colours title="The logo’s colours" colours={LOGO_COLOURS} onCopy={copy} />
        <Colours title="The interface’s colours" colours={INTERFACE_COLOURS} onCopy={copy} />
      </Section>

      <Section id="typography" title="Typography">
        <p className={s.text}>
          The typefaces in use today. xomoni.com serves each one itself, so no browser asks a font service.
        </p>
        <ul className={s.grid} aria-label="Typefaces">
          {TYPEFACES.map((typeface) => (
            <li key={typeface.id} className={s.card}>
              <p
                className={s.specimen}
                style={{ fontFamily: TYPEFACE_FAMILIES[typeface.id], fontWeight: typeface.weight }}
                data-typeface={typeface.id}
                lang={typeface.lang}
                dir={typeface.lang === 'fa' ? 'rtl' : undefined}
              >
                {typeface.sample}
              </p>
              <p className={s.name}>{typeface.name}</p>
              <p className={s.note}>{typeface.use}</p>
              <p className={s.note}>{typeface.license}</p>
            </li>
          ))}
        </ul>
      </Section>

      <Section id="rules" title="Rules">
        <ul className={s.list}>
          {LOGO_RULES.map((rule) => (
            <li key={rule}>{rule}</li>
          ))}
        </ul>
      </Section>

      <Section id="to-decide" title="To decide">
        <p className={s.text}>What the identity leaves open today.</p>
        <ul className={s.list}>
          {OPEN_DECISIONS.map((decision) => (
            <li key={decision}>{decision}</li>
          ))}
        </ul>
      </Section>

      <Section id="not-written-yet" title="Not written yet">
        <p className={s.text}>
          The parts of the brand book still to come. Each gets its own section here once decided.
        </p>
        <ul className={s.list}>
          {UPCOMING_PARTS.map((part) => (
            <li key={part.title}>
              <span className={s.upcoming}>
                <strong>{part.title}</strong>
                <Badge appearance="tint" color="informative">
                  Not written yet
                </Badge>
              </span>
              <span className={s.note}>{part.note}</span>
            </li>
          ))}
        </ul>
      </Section>
    </ConsolePage>
  );
}

/** The ground a logo stands on, in the ground's own colour, whatever the console's theme. */
function LogoStage({ ground, children }: { ground: Ground; children: ReactNode }) {
  const s = useStyles();
  return (
    <div
      className={s.stage}
      style={{ backgroundColor: GROUND_COLOURS[ground], color: GROUND_COLOURS[ground === 'dark' ? 'light' : 'dark'] }}
      data-ground={ground}
    >
      {children}
    </div>
  );
}
