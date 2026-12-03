'use client';
// /brand/analyses/<id> (#542): one analysis, read-only, as the brand AI wrote it and it was kept: its kind, when it was
// made, the note that it is brand insight and not a diagnosis, and its blocks through the brand book's one renderer
// (`blocks.tsx`, #545), which shows every text as text, never HTML. Earlier analyses open here the same way.
import { ANALYSIS_NAMES, type AnalysisRecord } from '../domain/analyses';
import { formatDay } from '../domain/history';
import { BRAND_ROUTES } from '../domain/routes';
import { TextLink } from '@/shared/ui/links';
import { BrandContentView } from './blocks';
import { NonClinicalNote, useBrandStyles } from './brand-page';
import { NOT_A_DIAGNOSIS } from './content';

/** One analysis, read-only, with the way back to all of them. */
export function AnalysisView({ analysis }: { analysis: AnalysisRecord }) {
  const s = useBrandStyles();
  return (
    <>
      <h1 className={s.title}>{ANALYSIS_NAMES[analysis.kind]}</h1>
      <p className={s.muted}>Made on {formatDay(analysis.createdAt)}.</p>
      <NonClinicalNote text={NOT_A_DIAGNOSIS} />
      <article className={s.card} aria-label={analysis.title}>
        <BrandContentView content={analysis.content} headingLevel={2} />
      </article>
      <p className={s.text}>
        <TextLink href={BRAND_ROUTES.analyses}>All your analyses</TextLink>
      </p>
    </>
  );
}
