import 'server-only';
// What the dashboard shows of the brand book (#544): while the switch is on, My Brand Book first in its menus and, on
// its Overview, a card with the person's next step, until their brand book is ready. While it is off, nothing: the
// dashboard is exactly what it was. The dashboard never fails because of the brand book: a profile it can't read only
// leaves the card out.
import { loadProfile } from '../application/use-cases';
import { type BrandCard, brandCard, journey } from '../domain/journey';
import { type BrandDeps, brandDeps } from './access';

/** The brand book on the dashboard: off, or on with the Overview's card (null when there is none to show). */
export type BrandOnDashboard = { readonly active: false } | { readonly active: true; readonly card: BrandCard | null };

/**
 * The brand book on the dashboard for this request. `withCard` is true on the Overview, the only place with the card;
 * elsewhere nothing is read but the switch. The person is already signed in: the dashboard checked the session.
 */
export async function brandOnDashboard(withCard: boolean, deps: BrandDeps = brandDeps): Promise<BrandOnDashboard> {
  if (!(await deps.active())) return { active: false };
  if (!withCard) return { active: true, card: null };
  const read = await loadProfile(await deps.store());
  if (!read.ok) {
    console.error('brand: the dashboard’s card could not load', read.problem, read.detail);
    return { active: true, card: null };
  }
  return { active: true, card: brandCard(journey(read.value)) };
}
