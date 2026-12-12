import { type Locator, type Page, expect } from '@playwright/test';
import { hydrated } from './hydration';

/**
 * A place of the dashboard's sidebar by its exact name, with X's disclosure in *My Channels* opened first while the
 * brand book is on and X is closed (#676): X's places (Overview to Account health) sit under it, closed on any page that
 * isn't one of them. With the brand book off there is no disclosure, and every place is in the sidebar as before.
 */
export async function sidebarPlace(page: Page, name: string): Promise<Locator> {
  const sidebar = page.getByRole('navigation', { name: 'Dashboard', exact: true });
  await expect(sidebar).toBeVisible();
  const link = sidebar.getByRole('link', { name, exact: true });
  const x = sidebar.getByRole('button', { name: 'X', exact: true });
  if ((await x.count()) > 0 && (await x.getAttribute('aria-expanded')) === 'false') {
    await (await hydrated(x)).click();
    await expect(x).toHaveAttribute('aria-expanded', 'true');
  }
  return link;
}
