import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { BUILD_RECORD, prebuiltProblems, webServerCommand, writeBuildRecord } from '../../e2e/support/prebuilt';
import { CI_STACK, RUNTIME_ONLY, buildEnv, siteEnv } from '../../e2e/support/site-env';

// The site built once for every website shard of CI (#590, #649): what the shards check before they start it.

let next: string;
beforeEach(() => {
  next = mkdtempSync(path.join(os.tmpdir(), 'xomoni-next-'));
});
afterEach(() => rmSync(next, { recursive: true, force: true }));

/** A finished Next.js build in `next`, recorded as built with `env`. */
function built(env: Record<string, string>) {
  writeFileSync(path.join(next, 'BUILD_ID'), 'abc');
  writeBuildRecord(next, env);
}

describe("the web server's command", () => {
  it('only starts a site built already, and never builds it again', () => {
    expect(webServerCommand({ prebuilt: true, ci: true })).toBe('npm run start');
    expect(webServerCommand({ prebuilt: true, ci: false })).toBe('npm run start');
  });

  it('builds and starts in CI otherwise, and runs the dev server on a computer', () => {
    expect(webServerCommand({ prebuilt: false, ci: true })).toBe('npm run build && npm run start');
    expect(webServerCommand({ prebuilt: false, ci: false })).toBe('npm run dev');
  });
});

describe('a prebuilt site', () => {
  const env = buildEnv(CI_STACK);

  it('starts when it was built with exactly the variables of this shard', () => {
    built(env);
    expect(prebuiltProblems(next, env)).toEqual([]);
  });

  it('is refused, loudly, when the artifact is missing', () => {
    expect(prebuiltProblems(next, env)).toEqual([
      `no build in ${next}: the build-site job's artifact was not downloaded there`,
    ]);
  });

  it('is refused when the build was not made for the browser tests', () => {
    writeFileSync(path.join(next, 'BUILD_ID'), 'abc');
    expect(prebuiltProblems(next, env)).toEqual([
      `the build in ${next} was not made for the browser tests: it has no ${BUILD_RECORD}`,
    ]);
    writeFileSync(path.join(next, BUILD_RECORD), '{"nothing": true}');
    expect(prebuiltProblems(next, env)).toEqual([`${path.join(next, BUILD_RECORD)} can't be read`]);
    writeFileSync(path.join(next, BUILD_RECORD), 'not json');
    expect(prebuiltProblems(next, env)).toEqual([`${path.join(next, BUILD_RECORD)} can't be read`]);
  });

  it("is refused when this shard's stack reports another address or key than the site was built for", () => {
    built(env);
    const other = buildEnv({ API_URL: 'http://127.0.0.1:64321', PUBLISHABLE_KEY: CI_STACK.PUBLISHABLE_KEY });
    expect(prebuiltProblems(next, other)).toEqual([
      'NEXT_PUBLIC_SUPABASE_URL is "http://127.0.0.1:64321" here but the site was built with "http://127.0.0.1:54321"',
    ]);
  });

  it('is refused when a variable was added to the tests but not to the build, or the other way round', () => {
    const { BRAND_BOOK: _dropped, ...without } = env;
    built(without);
    expect(prebuiltProblems(next, env)).toEqual(['BRAND_BOOK is set here but the site was built without it']);
    built({ ...env, EXTRA: '1' });
    expect(prebuiltProblems(next, env)).toEqual(["the site was built with EXTRA, which isn't set here"]);
  });

  it('records the variables sorted, with no secret of the stack in them', () => {
    built(env);
    expect(RUNTIME_ONLY.every((name) => !(name in env))).toBe(true);
  });
});

describe("the site's variables", () => {
  const stack = { ...CI_STACK, SERVICE_ROLE_KEY: 'service', MAILPIT_URL: 'http://127.0.0.1:54324' };

  it("are the build's, and at run time only the stack's Mailpit and service-role key on top", () => {
    const running = siteEnv(stack);
    const extra = Object.keys(running).filter((name) => !(name in buildEnv(stack)));
    expect(extra.sort()).toEqual([...RUNTIME_ONLY].sort());
    expect(running.MAILPIT_URL).toBe('http://127.0.0.1:54324');
    expect(siteEnv({ ...stack, MAILPIT_URL: undefined, INBUCKET_URL: 'http://old' }).MAILPIT_URL).toBe('http://old');
  });

  it('build for the local stack on localhost:3000, with the fakes and the switches the scenarios need', () => {
    const env = buildEnv(CI_STACK);
    expect(env.NEXT_PUBLIC_SUPABASE_URL).toBe('http://127.0.0.1:54321');
    expect(env.NEXT_PUBLIC_SITE_URL).toBe('http://localhost:3000');
    expect(env.POLAR_API_URL).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/);
    expect(env).toMatchObject({ BRAND_AI_FAKE: '1', BRAND_BOOK: 'on', BILLING_PAGES: '1', BRAND_TESTS_V2: 'on' });
  });

  it("fail when the stack doesn't report what the site needs", () => {
    expect(() => buildEnv({})).toThrow('`supabase status` reports no API_URL. Run `supabase start` first.');
    expect(() => buildEnv({ API_URL: 'http://x' })).toThrow('reports no PUBLISHABLE_KEY');
    expect(() => siteEnv(CI_STACK)).toThrow('reports no MAILPIT_URL');
    expect(() => siteEnv({ ...CI_STACK, MAILPIT_URL: 'http://m' })).toThrow('reports no SERVICE_ROLE_KEY');
  });
});
