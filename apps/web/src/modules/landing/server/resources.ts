import 'server-only';
// The Resources page's server side (#688): its metadata, a public, indexable page with the site's own share card. The
// page reads no request and no switch, so it is prerendered and stays static.
import type { Metadata } from 'next';
import { publicPage } from '@/shared/config/page-metadata';
import { RESOURCES_PAGE, RESOURCES_PATH } from '../domain/resources';

/** The page's public address, for `sitemap.xml`. */
export function resourcePaths(): string[] {
  return [RESOURCES_PATH];
}

/** `/resources`' metadata: its title and description, its canonical address and `og:url`, and the site's card. */
export function resourcesMetadata(): Metadata {
  return publicPage({ path: RESOURCES_PATH, title: RESOURCES_PAGE.metaTitle, description: RESOURCES_PAGE.description });
}
