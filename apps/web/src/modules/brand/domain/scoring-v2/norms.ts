// Norm tables (#618): a raw mean's percentile in a norm group, for tests scored against published norms (the
// personality test). A table is either a normal approximation (the group's mean and standard deviation of the raw
// mean, as published norms usually give them) or explicit points, raw mean → percentile, interpolated. The caller
// picks the group (such as sex × age band) and the form (a short-form table for basic); the scorer only reads it.
import { clamp, round1, tidy } from './math';

/** One point of an empirical norm table: a raw mean and its percentile (0–100). */
export interface NormPoint {
  readonly raw: number;
  readonly percentile: number;
}

/** A norm table for one score: a normal approximation, or points sorted or not (they are sorted here). */
export type NormTable = { readonly mean: number; readonly sd: number } | { readonly points: readonly NormPoint[] };

/** The lowest and highest percentile a normal table reports, so nobody is told they are at 0 or 100. */
export const PERCENTILE_FLOOR = 0.1;
/** See `PERCENTILE_FLOOR`. */
export const PERCENTILE_CEILING = 99.9;

/** The standard normal distribution's cumulative probability at `z` (Abramowitz and Stegun 7.1.26, error < 1.5e-7). */
export function normalCdf(z: number): number {
  const x = Math.abs(z) / Math.SQRT2;
  const t = 1 / (1 + 0.3275911 * x);
  const poly = t * (0.254829592 + t * (-0.284496736 + t * (1.421413741 + t * (-1.453152027 + t * 1.061405429))));
  const erf = 1 - poly * Math.exp(-x * x);
  return tidy(z >= 0 ? (1 + erf) / 2 : (1 - erf) / 2);
}

/**
 * The percentile of a raw mean in a norm table, with one decimal. A normal table gives `100 × Φ((raw − mean) / sd)`,
 * held within 0.1–99.9; a table of points is interpolated linearly between its two neighbouring points and held at
 * its first and last percentile beyond them. `null` for a table that can't answer (no points, an sd of 0 or less).
 */
export function percentileOf(raw: number, table: NormTable): number | null {
  if ('mean' in table) {
    if (!(table.sd > 0)) return null;
    return round1(clamp(100 * normalCdf((raw - table.mean) / table.sd), PERCENTILE_FLOOR, PERCENTILE_CEILING));
  }
  const points = [...table.points].sort((a, b) => a.raw - b.raw);
  const first = points[0];
  const last = points.at(-1);
  if (!first || !last) return null;
  if (raw <= first.raw) return round1(first.percentile);
  if (raw >= last.raw) return round1(last.percentile);
  for (let i = 1; i < points.length; i++) {
    const high = points[i];
    const low = points[i - 1];
    if (!high || !low || raw > high.raw) continue;
    const share = high.raw === low.raw ? 1 : (raw - low.raw) / (high.raw - low.raw);
    return round1(low.percentile + share * (high.percentile - low.percentile));
  }
  return round1(last.percentile);
}
