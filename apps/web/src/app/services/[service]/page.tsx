import type { Metadata } from 'next';
import { serviceMetadata, serviceOr404, serviceParams, servicesPageProps } from '@/modules/landing/server/services';
import { ServicePage } from '@/modules/landing/ui/services-page';

/**
 * The whole page is made ahead, never streamed per request: an address that names no service is rendered in full
 * before it is served, so its 404 is the response's status, not only the page's text (as `/algorithm/<month>` does).
 */
export const ensureStatic = 'navigation';

/** The address's segment after `/services/`: a service's id. */
type Props = { params: Promise<{ service: string }> };

/** Every service's page is built ahead; any other address answers 404. */
export function generateStaticParams() {
  return serviceParams();
}

/** The page's title and description: the service's own. */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { service } = await params;
  return serviceMetadata(service);
}

/** `/services/<id>`: one service's landing page (#638, `modules/landing`). */
export default async function ServiceRoute({ params }: Props) {
  const { service } = await params;
  return <ServicePage service={serviceOr404(service)} {...servicesPageProps()} />;
}
