import type { ProductDocument, ProductDocumentVersion } from '../domain/document';

/**
 * Where product documents are kept (ADR-0048, ADR-0049). Every call runs as the person asking, signed in or not, so the
 * database decides what they may read or add: Row Level Security lets only a super-admin read or add a version, and a
 * security-definer function gives anyone the newest version of a published document. The use cases ask
 * {@link ProductDocumentStore.isSuperadmin} first only to choose between the two. Calls throw when the store can't
 * answer.
 */
export interface ProductDocumentStore {
  /** Whether the signed-in person is a super-admin. Only for someone signed in: the database refuses a visitor. */
  isSuperadmin(): Promise<boolean>;
  /**
   * The newest version of a published document, for anyone, signed in or not (`public_product_document`); null when the
   * document isn't published or has no version yet. Never an older version.
   */
  published(slug: string): Promise<ProductDocument | null>;
  /** The newest version of a document, or null when it has none. A super-admin's read. */
  latest(slug: string): Promise<ProductDocument | null>;
  /** The version with this id, when it belongs to one of `slugs`; otherwise null. A super-admin's read. */
  byId(slugs: readonly string[], id: number): Promise<ProductDocument | null>;
  /** A document's versions, newest first, at most `limit`. A super-admin's read. */
  versions(slug: string, limit: number): Promise<ProductDocumentVersion[]>;
  /** Stores a new version and returns it. A super-admin's write. */
  add(input: { readonly slug: string; readonly title: string; readonly html: string }): Promise<ProductDocumentVersion>;
}
