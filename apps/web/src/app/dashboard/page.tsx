import type { Metadata } from 'next';
import { privatePage } from '@/shared/config/page-metadata';
import { DashboardScreen } from './screen';

/** Signed in only, so out of search engines and with no address of its own to share (#513). */
export const metadata: Metadata = privatePage('Dashboard');

/** `/dashboard`: the dashboard's Overview (#245). */
export default function DashboardPage() {
  return <DashboardScreen />;
}
