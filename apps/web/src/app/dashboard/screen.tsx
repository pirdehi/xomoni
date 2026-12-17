import { Suspense } from 'react';
import { requireViewer } from '@/modules/auth/server/session';
import { featureAccess } from '@/modules/billing/server/plan';
import { brandOnDashboard } from '@/modules/brand/server/entry';
import { brandMenuSwitches } from '@/modules/brand/server/menu';
import { BrandMenuProvider } from '@/modules/brand/ui/brand-menu';
import { XomoniAgent } from '@/modules/brand/ui/xomoni';
import { loadDashboardSnapshot } from '@/modules/dashboard/server/load';
import { sectionOr404 } from '@/modules/dashboard/server/sections';
import { Dashboard } from '@/modules/dashboard/ui/dashboard';
import { DashboardMain, DashboardSkeleton } from '@/modules/dashboard/ui/dashboard-shell';
import { SiteFooter, SiteHeader } from '@/shared/ui/site-chrome';

/**
 * One place of the dashboard (#245): the site's header, the frame with the place, and the footer. The place's address
 * segment (`slug`, none for Overview) is read inside the Suspense boundary, as Cache Components ask: an unknown place
 * shows the not-found page there. For Reach, the person's plan is read here, on the server, and decides whether the
 * place opens (#423, ADR-0042). The brand book's switch is read here too: while it is on, the menus are brand first
 * (#565), Overview has its card (#544), and Xomoni's round button and window are on every place (#748); the switches
 * that change where My brand's places lead are handed to its menus (#630).
 */
export function DashboardScreen({ slug }: { slug?: Promise<string> }) {
  return (
    <>
      <SiteHeader app />
      <BrandMenuProvider switches={brandMenuSwitches()}>
        <DashboardMain>
          <Suspense fallback={<DashboardSkeleton />}>
            <DashboardContent slug={slug} />
          </Suspense>
        </DashboardMain>
      </BrandMenuProvider>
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
  const dashboard = <Dashboard viewer={viewer} initial={snapshot} section={section} reach={reach} brand={brand} />;
  // Xomoni, the brand agent (#748), on the dashboard too while the brand book is on for the person.
  return brand.active ? <XomoniAgent>{dashboard}</XomoniAgent> : dashboard;
}
