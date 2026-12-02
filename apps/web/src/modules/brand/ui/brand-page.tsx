'use client';
// The frame of every brand page (#541): one main column, its loading state while the server reads, the message when
// it couldn't, and the non-clinical note every test and result carries (ADR-0052).
import {
  Button,
  MessageBar,
  MessageBarBody,
  Skeleton,
  SkeletonItem,
  makeStyles,
  tokens,
  typographyStyles,
} from '@fluentui/react-components';
import { Info16Regular } from '@fluentui/react-icons';
import type { ReactNode } from 'react';
import { NON_CLINICAL_NOTE } from './content';

/** The styles the brand pages share. */
export const useBrandStyles = makeStyles({
  main: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalXL,
    boxSizing: 'border-box',
    width: '100%',
    maxWidth: '800px',
    margin: '0 auto',
    padding: `32px ${tokens.spacingHorizontalL} 64px`,
    '@media (min-width: 640px)': { padding: `48px ${tokens.spacingHorizontalXXL} 80px` },
  },
  title: { ...typographyStyles.title2, margin: 0, color: tokens.colorNeutralForeground1 },
  subtitle: { ...typographyStyles.subtitle2, margin: 0, color: tokens.colorNeutralForeground1 },
  lead: { margin: 0, color: tokens.colorNeutralForeground2, fontSize: tokens.fontSizeBase400 },
  text: { margin: 0, color: tokens.colorNeutralForeground2 },
  muted: { margin: 0, color: tokens.colorNeutralForeground3, fontSize: tokens.fontSizeBase200 },
  card: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalM,
    padding: tokens.spacingHorizontalXL,
    border: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
    borderRadius: tokens.borderRadius2XLarge,
    backgroundColor: tokens.colorNeutralBackground1,
    minWidth: 0,
  },
  row: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: tokens.spacingHorizontalS },
  stack: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalM },
  list: { margin: 0, paddingLeft: tokens.spacingHorizontalXL, color: tokens.colorNeutralForeground2 },
  note: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalXS,
    margin: 0,
    color: tokens.colorNeutralForeground3,
    fontSize: tokens.fontSizeBase200,
  },
  visuallyHidden: {
    position: 'absolute',
    width: '1px',
    height: '1px',
    margin: '-1px',
    padding: 0,
    overflow: 'hidden',
    clipPath: 'inset(50%)',
    whiteSpace: 'nowrap',
    border: 0,
  },
});

/** A brand page's main column. */
export function BrandMain({ children }: { children: ReactNode }) {
  const s = useBrandStyles();
  return <main className={s.main}>{children}</main>;
}

/** Stands in for a brand page while the server reads it (`aria-busy`). */
export function BrandSkeleton({ label }: { label: string }) {
  return (
    <Skeleton aria-busy aria-label={label} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <SkeletonItem size={32} />
      <SkeletonItem size={96} />
      <SkeletonItem size={96} />
    </Skeleton>
  );
}

/** What a brand page shows when the server couldn't read it: the message, and a way to load it again. */
export function BrandLoadError({ title, message }: { title: string; message: string }) {
  const s = useBrandStyles();
  return (
    <>
      <h1 className={s.title}>{title}</h1>
      <MessageBar intent="error" role="alert">
        <MessageBarBody>{message}</MessageBarBody>
      </MessageBar>
      <div>
        <Button onClick={() => window.location.reload()}>Reload</Button>
      </div>
    </>
  );
}

/** The note on every test and result, and on the interview and the analyses (#542): insight, never a diagnosis. */
export function NonClinicalNote({ text = NON_CLINICAL_NOTE }: { text?: string }) {
  const s = useBrandStyles();
  return (
    <p className={s.note}>
      <Info16Regular aria-hidden />
      {text}
    </p>
  );
}
