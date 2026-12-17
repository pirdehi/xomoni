import type { Metadata } from 'next';
import { Suspense } from 'react';
import { coachPageRedirect } from '@/modules/brand/server/pages';

export const metadata: Metadata = { title: 'Xomoni', robots: { index: false, follow: false } };

/**
 * `/brand/coach`: the brand coach's old page (#546). Since Xomoni, the brand agent (#748), it opens the agent's window
 * on Your journey, so an old link or bookmark still leads to the agent. The redirect reads the session, so it is inside
 * a Suspense boundary, as Cache Components ask.
 */
export default function BrandCoachPage() {
  return (
    <Suspense fallback={null}>
      <CoachRedirect />
    </Suspense>
  );
}

async function CoachRedirect() {
  return coachPageRedirect();
}
