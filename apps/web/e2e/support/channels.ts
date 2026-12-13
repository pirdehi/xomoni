import { type Locator, type Page, expect } from '@playwright/test';
import { hydrated } from './hydration';

/**
 * Opens a fold of the brand-first sidebar (My brand, My Channels or X) if it is closed, as a person would; does nothing
 * where the fold is absent (the brand book off, or X while My Channels is closed). The server draws every fold at its
 * default, and the browser redraws the tab's stored choice just after hydrating, so a fold read closed at that moment
 * may open by itself: the state is read again, and pressed again, until the fold is open.
 */
export async function openFold(sidebar: Locator, name: string): Promise<void> {
  // The page streams in: the sidebar first, so a fold not in it is truly absent.
  await expect(sidebar).toBeVisible();
  const fold = sidebar.getByRole('button', { name, exact: true });
  if ((await fold.count()) === 0) return;
  await hydrated(fold);
  await expect(async () => {
    if ((await fold.getAttribute('aria-expanded')) === 'false') await fold.click();
    await expect(fold).toHaveAttribute('aria-expanded', 'true', { timeout: 1_000 });
  }).toPass();
}

/** Closes a fold of the brand-first sidebar if it is open, as a person would: `openFold`'s converse. */
export async function closeFold(sidebar: Locator, name: string): Promise<void> {
  const fold = sidebar.getByRole('button', { name, exact: true });
  await hydrated(fold);
  await expect(async () => {
    if ((await fold.getAttribute('aria-expanded')) === 'true') await fold.click();
    await expect(fold).toHaveAttribute('aria-expanded', 'false', { timeout: 1_000 });
  }).toPass();
}

/**
 * A place of the dashboard's sidebar by its exact name. While the brand book is on, *My Channels* and X inside it are
 * closed until the person opens them (#676, founder 2026-12-13), and the choice lasts for the tab: a place not shown
 * yet is reached by opening *My Channels*, then X, as a person would. With the brand book off there are no folds, and
 * every place is in the sidebar as before.
 */
export async function sidebarPlace(page: Page, name: string): Promise<Locator> {
  const sidebar = page.getByRole('navigation', { name: 'Dashboard', exact: true });
  await expect(sidebar).toBeVisible();
  const link = sidebar.getByRole('link', { name, exact: true });
  if ((await link.count()) === 0) {
    await openFold(sidebar, 'My Channels');
    await openFold(sidebar, 'X');
  }
  return link;
}
