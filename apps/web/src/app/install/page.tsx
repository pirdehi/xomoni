import type { Metadata } from 'next';
import { publicPage } from '@/shared/config/page-metadata';
import { InstallPage } from '@/modules/landing/ui/install-page';

export const metadata: Metadata = publicPage({
  path: '/install',
  title: 'Install',
  description: 'Install the Xomoni extension from its latest release, in Chrome, Edge or Brave.',
  ownCard: true,
});

/** `/install`: the install guide (#44, `modules/landing`). */
export default function Install() {
  return <InstallPage />;
}
