import 'server-only';
// The services' pages' server side (#638): the brand book's switch, read from the server's environment as the home
// page reads it (`home.ts`), so the pages are prerendered and stay static; each page's metadata; and the service an
// address names, or the site's 404. Each page names its own address and share card (#513).
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { publicPage } from '@/shared/config/page-metadata';
import { serviceCard } from '@/shared/config/share-cards';
import { SERVICE_IDS, SERVICES_HUB, SERVICES_PATH, type Service, serviceById, servicePath } from '../domain/services';
import { homePageProps } from './home';

/** What a services page takes from the server: whether the brand book is on, and whether its tests are the five. */
export interface ServicesPageProps {
  brandBook: boolean;
  /** Whether the brand book's tests are the five (`BRAND_TESTS_V2=on`, #680), for the questions that count them. */
  fiveTests: boolean;
}

/**
 * The pages' props, from the server's environment: the brand book only while `BRAND_BOOK` is exactly `on`, and the
 * five tests only while `BRAND_TESTS_V2` is.
 */
export function servicesPageProps(env: Readonly<Record<string, string | undefined>> = process.env): ServicesPageProps {
  return homePageProps(env);
}

/** Every service page's address segment, for the build to make each one ahead. */
export function serviceParams(): { service: string }[] {
  return SERVICE_IDS.map((service) => ({ service }));
}

/** The services' public addresses, the hub first, then each service in the journey's order: what `sitemap.xml` lists. */
export function servicePaths(): string[] {
  return [SERVICES_PATH, ...SERVICE_IDS.map(servicePath)];
}

/** The service an address names; any other address is the site's 404, rendered as the response's own status. */
export function serviceOr404(id: string): Service {
  const service = serviceById(id);
  if (!service) notFound();
  return service;
}

/**
 * The hub's metadata: its title and description, its canonical address and `og:url`, and its own share card
 * (`app/services/opengraph-image.tsx`, #513). Public and indexable.
 */
export function servicesHubMetadata(): Metadata {
  return publicPage({
    path: SERVICES_PATH,
    title: SERVICES_HUB.title,
    description: SERVICES_HUB.description,
    ownCard: true,
  });
}

/**
 * A service page's metadata: its title and description, its address and its own share card
 * (`app/services/[service]/opengraph-image.tsx`, #513), named here with the card's text alternative, which the one
 * card file can't give per service. None for an address that names no service (its 404 has the site's own).
 */
export function serviceMetadata(id: string): Metadata {
  const service = serviceById(id);
  const card = serviceCard(id);
  if (!service || !card) return {};
  return publicPage({
    path: servicePath(service.id),
    title: service.title,
    description: service.description,
    ownCard: { alt: card.alt },
  });
}
