import { createBrowserSupabase } from '@/shared/supabase/browser';
import { addVersion } from '../application/product-docs';
import { createSupabaseProductDocumentStore } from '../infrastructure/supabase-product-docs';

/**
 * Browser composition root for the versions page. A new version goes from the super-admin's browser straight to
 * Supabase, where Row Level Security checks again that they are a super-admin (ADR-0048).
 */
export const browserProductDocs = {
  /**
   * Adds a version of the product document in `language` (`fa` or `en`, as the form sent it; anything else is refused
   * before any request, ADR-0049).
   */
  addVersion: (input: { readonly language: string; readonly title: string; readonly html: string }) =>
    addVersion(createSupabaseProductDocumentStore(createBrowserSupabase()), input),
};
