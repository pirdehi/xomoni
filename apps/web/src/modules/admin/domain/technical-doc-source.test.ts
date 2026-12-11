import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseMarkdown, tableOfContents } from './markdown';
import { TECHNICAL_DOC_MARKDOWN, TECHNICAL_DOC_PATH } from './technical-doc-source';

const ROOT = join(__dirname, '../../../../../..');

describe('the technical document’s copy in the console (#646)', () => {
  it('is docs/TECHNICAL.md exactly: run npm run technical-doc after editing it', () => {
    expect(TECHNICAL_DOC_PATH).toBe('docs/TECHNICAL.md');
    expect(TECHNICAL_DOC_MARKDOWN).toBe(readFileSync(join(ROOT, TECHNICAL_DOC_PATH), 'utf8'));
  });

  it('starts with its title and has contents', () => {
    const blocks = parseMarkdown(TECHNICAL_DOC_MARKDOWN, TECHNICAL_DOC_PATH);
    expect(blocks[0]).toMatchObject({ kind: 'heading', level: 1 });
    expect(tableOfContents(blocks).length).toBeGreaterThan(0);
  });
});
