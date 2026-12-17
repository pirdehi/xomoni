import type { Metadata } from 'next';
import { coachPageRedirect } from '@/modules/brand/server/pages';

export const metadata: Metadata = { title: 'Xomoni', robots: { index: false, follow: false } };

/**
 * `/brand/coach`: the brand coach's old page (#546). Since Xomoni, the brand agent (#748), it opens the agent's window
 * on Your journey, so an old link or bookmark still leads to the agent.
 */
export default async function BrandCoachPage() {
  return coachPageRedirect();
}
