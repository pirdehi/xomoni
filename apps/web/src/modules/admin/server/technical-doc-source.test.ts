// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { render, screen } from '@testing-library/react';
import { createElement } from 'react';
import { describe, expect, it } from 'vitest';
import { parseMarkdown, tableOfContents } from '../domain/markdown';
import { TECHNICAL_DOC_PATH } from '../domain/technical-doc';
import { TechnicalDoc } from '../ui/technical-doc';
import { TECHNICAL_DOC_MARKDOWN } from './technical-doc-source';

const ROOT = join(__dirname, '../../../../../..');

describe('the technical document’s copy in the console (#646)', () => {
  it('is docs/TECHNICAL.md exactly: run npm run technical-doc after editing it', () => {
    expect(TECHNICAL_DOC_PATH).toBe('docs/TECHNICAL.md');
    expect(TECHNICAL_DOC_MARKDOWN).toBe(readFileSync(join(ROOT, TECHNICAL_DOC_PATH), 'utf8'));
  });

  it('is for the server alone: the module says so before anything else', () => {
    const source = readFileSync(join(__dirname, 'technical-doc-source.ts'), 'utf8');
    expect(source.split('\n').find((line) => line.startsWith('import'))).toBe("import 'server-only';");
  });

  it('starts with its title and has contents', () => {
    const blocks = parseMarkdown(TECHNICAL_DOC_MARKDOWN, TECHNICAL_DOC_PATH);
    expect(blocks[0]).toMatchObject({ kind: 'heading', level: 1 });
    expect(tableOfContents(blocks).length).toBeGreaterThan(0);
  });

  it('draws as a page whose every anchor link names a heading on it', () => {
    render(createElement(TechnicalDoc, { markdown: TECHNICAL_DOC_MARKDOWN }));
    const ids = new Set([...document.querySelectorAll('[id]')].map((element) => element.id));
    const anchors = screen.getAllByRole('link').filter((link) => link.getAttribute('href')?.startsWith('#'));
    expect(anchors.length).toBeGreaterThan(0);
    for (const link of anchors)
      expect(ids.has(link.getAttribute('href')!.slice(1)), link.getAttribute('href')!).toBe(true);
  });
});
