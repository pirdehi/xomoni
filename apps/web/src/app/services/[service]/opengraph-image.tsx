import { notFound } from 'next/navigation';
import { SHARE_CARD_SIZE, SHARE_CARD_TYPE } from '@/shared/config/page-metadata';
import { SERVICE_CARD_NAMES, serviceCard } from '@/shared/config/share-cards';
import { shareCardImage } from '@/shared/ui/share-card';

/** 1200 × 630, the size every app shows whole. */
export const size = SHARE_CARD_SIZE;

/** A PNG. */
export const contentType = SHARE_CARD_TYPE;

/** Every service's card is drawn ahead, at build time; any other address answers 404. */
export function generateStaticParams() {
  return SERVICE_CARD_NAMES.map((service) => ({ service }));
}

/**
 * The share card of `/services/<id>` (#513, #638): drawn once at build time by `shared/ui/share-card.tsx`, from the
 * repository's files only. Its text alternative differs per service, so the page names the card with it
 * (`serviceMetadata` in `modules/landing/server/services.ts`) rather than this file exporting one `alt` for all three.
 */
export default async function Image({ params }: { params: Promise<{ service: string }> }) {
  const card = serviceCard((await params).service);
  if (!card) notFound();
  return shareCardImage(card);
}
