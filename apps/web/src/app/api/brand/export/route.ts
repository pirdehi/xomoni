import type { NextRequest } from 'next/server';
import { handleBrandExport } from '@/modules/brand/server/brand-data';

/** Downloads the signed-in person's brand data as one JSON file, from the account page (#547, ADR-0050). */
export function GET(request: NextRequest) {
  return handleBrandExport(request);
}
