import { handleProductDocument } from '@/modules/product-docs/server/document';

/**
 * `/product/document`: the product document, public by link in Persian and English since ADR-0049 (`?lang=fa`,
 * `?lang=en`, else the browser's language), with a super-admin's extras (the versions link, `?v=`) as in ADR-0048,
 * linked from the console's sidebar (#516). Its Content-Security-Policy, which sandboxes the page, is set for this path
 * in `next.config.ts`.
 */
export function GET(request: Request): Promise<Response> {
  return handleProductDocument(request);
}
