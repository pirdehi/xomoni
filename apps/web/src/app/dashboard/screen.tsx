import { Suspense } from 'react';
import { requireViewer } from '@/modules/auth/server/session';
import { featureAccess } from '@/modules/billing/server/plan';
import { brandOnDashboard } from '@/modules/brand/server/entry';
import { loadDashboardSnapshot } from '@/modules/dashboard/server/load';
import { sectionOr404 } from '@/modules/dashboard/server/sections';
import { Dashboard } from '@/modules/dashboard/ui/dashboard';
import { DashboardMain, DashboardSkeleton } from '@/modules/dashboard/ui/dashboard-shell';
import { SiteFooter, SiteHeader } from '@/shared/ui/site-chrome';

/**
 * One place of the dashboard (#245): the site's header, the frame with the place, and the footer. The place's address
 * segment (`slug`, none for Overview) is read inside the Suspense boundary, as Cache Components ask: an unknown place
 * shows the not-found page there. For Reach, the person's plan is read here, on the server, and decides whether the
 * place opens (#423, ADR-0042). The brand book's switch is read here too: while it is on, My Brand Book comes first in
 * the menus, and Overview has its card (#544).
 */
export function DashboardScreen({ slug }: { slug?: Promise<string> }) {
  return (
    <>
      <SiteHeader app />
      <DashboardMain>
        <Suspense fallback={<DashboardSkeleton />}>
          <DashboardContent slug={slug} />
        </Suspense>
      </DashboardMain>
      <SiteFooter />
    </>
  );
}

async function DashboardContent({ slug }: { slug?: Promise<string> }) {
  const section = sectionOr404(slug === undefined ? undefined : await slug);
  const viewer = await requireViewer(section.id === 'overview' ? '/dashboard' : `/dashboard/${section.id}`);
  const [snapshot, reach, brand] = await Promise.all([
    loadDashboardSnapshot(),
    section.id === 'reach' ? featureAccess('reach-website') : undefined,
    brandOnDashboard(section.id === 'overview'),
  ]);
  return <Dashboard viewer={viewer} initial={snapshot} section={section} reach={reach} brand={brand} />;
}
