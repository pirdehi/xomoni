import path from 'node:path';
import type { NextConfig } from 'next';
import {
  EMBEDDABLE_PATHS,
  MY_CLOUD_PATHS,
  PRIVATE_DOCUMENT_PATHS,
  RATER_LINK_PATHS,
  embeddableHeaders,
  myCloudHeaders,
  privateDocumentHeaders,
  raterLinkHeaders,
  securityHeaders,
} from './src/shared/config/security-headers';
import { oldBrandRedirects } from './src/modules/brand/domain/routes';

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  experimental: {
    // Group CSS by what each route uses (#687): with the default merging, Turbopack put the header's CSS module and the
    // brand book's font specimens (Fraunces, Inter and the rest, `modules/brand/ui/fonts.ts`) in one chunk served on
    // every page, so the home page declared fonts Sky material bans (e2e/sky-material.spec.ts, S645-06).
    cssChunking: 'graph',
  },
  // Workspace packages ship TypeScript source.
  transpilePackages: [
    '@xomoni/bridge',
    '@xomoni/consent',
    '@xomoni/db',
    '@xomoni/entitlements',
    '@xomoni/fluent-theme',
    '@xomoni/sky-material',
  ],
  // CSP, HSTS, framing and the rest, on every response (ADR-0014). Later entries override earlier ones.
  headers() {
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    if (!supabaseUrl)
      throw new Error(
        'Missing NEXT_PUBLIC_SUPABASE_URL: copy apps/web/.env.example to apps/web/.env.local, or set it in Vercel.',
      );
    const settings = {
      supabaseUrl,
      siteUrl: process.env.NEXT_PUBLIC_SITE_URL,
      dev: process.env.NODE_ENV === 'development',
    };
    return Promise.resolve([
      { source: '/:path*', headers: securityHeaders(settings) },
      ...EMBEDDABLE_PATHS.map((source) => ({ source, headers: embeddableHeaders() })),
      ...PRIVATE_DOCUMENT_PATHS.map((source) => ({ source, headers: privateDocumentHeaders() })),
      ...RATER_LINK_PATHS.map((source) => ({ source, headers: raterLinkHeaders() })),
      // Cloud's page alone talks to Telegram (ADR-0069 §10): its policy replaces the site's there.
      ...MY_CLOUD_PATHS.map((source) => ({ source, headers: myCloudHeaders(settings) })),
    ]);
  },
  // The brand pages left `/brand` for the site's top level (#765): every old address leads to its new one, the query kept.
  redirects() {
    return Promise.resolve([...oldBrandRedirects()]);
  },
  turbopack: {
    // npm workspaces hoist dependencies to the monorepo root.
    root: path.join(__dirname, '..', '..'),
  },
};

export default nextConfig;
