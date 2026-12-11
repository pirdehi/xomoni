import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { runsTests } from '../../e2e/support/heavy-run';
import { FILES_ENV, specFilesFromEnv } from '../../e2e/support/spec-files';

// The spec files of one CI shard (#649), and when a Playwright process counts as a heavy run.

const E2E = path.join(__dirname, '..', '..', 'e2e');

describe('the spec files of a shard', () => {
  it('are every spec file when the variable is unset', () => {
    expect(specFilesFromEnv(E2E, undefined)).toBeUndefined();
  });

  it('match exactly the files named, and no file whose name only ends the same', () => {
    const matchers = specFilesFromEnv(E2E, 'home.spec.ts  auth.spec.ts\n')!;
    const matches = (file: string) => matchers.some((re) => re.test(path.join(E2E, file)));
    expect(matches('home.spec.ts')).toBe(true);
    expect(matches('auth.spec.ts')).toBe(true);
    expect(matches('brand-home.spec.ts')).toBe(false);
    expect(matches('home.spec.tsx')).toBe(false);
    expect(matches('extension/home.spec.ts')).toBe(false);
  });

  it('fail the run when the variable is set but names nothing, or a file that does not exist', () => {
    expect(() => specFilesFromEnv(E2E, '')).toThrow(`${FILES_ENV} is set but names no spec file`);
    expect(() => specFilesFromEnv(E2E, '  \n')).toThrow('names no spec file');
    expect(() => specFilesFromEnv(E2E, 'home.spec.ts gone.spec.ts')).toThrow(
      `${FILES_ENV} names spec files that don't exist in ${E2E}: gone.spec.ts`,
    );
  });
});

describe('a heavy browser-test run', () => {
  const node = ['/usr/bin/node', '/x/node_modules/playwright/cli.js'];

  it('is the runner running tests', () => {
    expect(runsTests([...node, 'test'], {})).toBe(true);
    expect(runsTests([...node, 'test', '-c', 'playwright.extension.config.ts', '--grep', '@task-1'], {})).toBe(true);
  });

  it('is not a worker, an editor listing the tests, the UI mode, help, or another command', () => {
    expect(runsTests([...node, 'test'], { TEST_WORKER_INDEX: '0' })).toBe(false);
    expect(runsTests([...node, 'test'], { TEST_PARALLEL_INDEX: '1' })).toBe(false);
    for (const flag of ['--list', '--ui', '--ui-port=0', '--help', '-h'])
      expect(runsTests([...node, 'test', flag], {}), flag).toBe(false);
    expect(runsTests([...node, 'show-report'], {})).toBe(false);
    expect(runsTests([...node, 'test-server'], {})).toBe(false);
  });
});
