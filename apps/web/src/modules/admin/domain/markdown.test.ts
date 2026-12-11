import { describe, expect, it } from 'vitest';
import {
  REPOSITORY_BLOB,
  parseInline,
  parseMarkdown,
  plainText,
  resolveDocLink,
  slugify,
  tableOfContents,
  type Block,
} from './markdown';

const FROM = 'docs/TECHNICAL.md';

describe('resolveDocLink (#646)', () => {
  it('keeps an anchor on the page', () => {
    expect(resolveDocLink('#ci-cd', FROM)).toEqual({ kind: 'anchor', id: 'ci-cd' });
  });

  it('sends https and mailto links as written', () => {
    expect(resolveDocLink('https://nextjs.org/docs', FROM)).toEqual({
      kind: 'external',
      url: 'https://nextjs.org/docs',
    });
    expect(resolveDocLink('mailto:security@example.com', FROM)).toEqual({
      kind: 'external',
      url: 'mailto:security@example.com',
    });
  });

  it('opens a relative path on GitHub, resolved against the file’s folder, with its anchor', () => {
    expect(resolveDocLink('ARCHITECTURE.md', FROM)).toEqual({
      kind: 'external',
      url: `${REPOSITORY_BLOB}docs/ARCHITECTURE.md`,
    });
    expect(resolveDocLink('./adr/0014-security-headers-and-a-static-csp.md#decision', FROM)).toEqual({
      kind: 'external',
      url: `${REPOSITORY_BLOB}docs/adr/0014-security-headers-and-a-static-csp.md#decision`,
    });
    expect(resolveDocLink('../apps/web/README.md', FROM)).toEqual({
      kind: 'external',
      url: `${REPOSITORY_BLOB}apps/web/README.md`,
    });
  });

  it('follows nothing dangerous or outside the repository', () => {
    for (const href of [
      'javascript:alert(1)',
      'JavaScript:alert(1)',
      'data:text/html,hi',
      'http://example.com',
      'vbscript:x',
      '../../etc/passwd',
      '/etc/passwd',
      '\\\\host\\share',
      '',
      '#',
    ]) {
      expect(resolveDocLink(href, FROM), href).toEqual({ kind: 'none' });
    }
  });
});

describe('slugify (#646)', () => {
  it('makes GitHub’s anchors', () => {
    expect(slugify('8. CI/CD')).toBe('8-cicd');
    expect(slugify('Frontend: the website (`apps/web`)')).toBe('frontend-the-website-appsweb');
    expect(slugify('Local development')).toBe('local-development');
    expect(slugify('Row Level Security & grants')).toBe('row-level-security--grants');
    expect(slugify('snake_case and kebab-case')).toBe('snake_case-and-kebab-case');
  });
});

describe('parseInline (#646)', () => {
  it('reads code, bold and links, the rest as text', () => {
    expect(parseInline('Run `npm run verify` **before** a [push](../CONTRIBUTING.md).', FROM)).toEqual([
      { kind: 'text', text: 'Run ' },
      { kind: 'code', text: 'npm run verify' },
      { kind: 'text', text: ' ' },
      { kind: 'strong', children: [{ kind: 'text', text: 'before' }] },
      { kind: 'text', text: ' a ' },
      {
        kind: 'link',
        href: { kind: 'external', url: `${REPOSITORY_BLOB}CONTRIBUTING.md` },
        children: [{ kind: 'text', text: 'push' }],
      },
      { kind: 'text', text: '.' },
    ]);
  });

  it('keeps Markdown inside inline code as written, and a link around code', () => {
    expect(parseInline('`**not bold** [x](y)`', FROM)).toEqual([{ kind: 'code', text: '**not bold** [x](y)' }]);
    expect(parseInline('[`ci.yml`](../.github/workflows/ci.yml)', FROM)).toEqual([
      {
        kind: 'link',
        href: { kind: 'external', url: `${REPOSITORY_BLOB}.github/workflows/ci.yml` },
        children: [{ kind: 'code', text: 'ci.yml' }],
      },
    ]);
    expect(parseInline('`` a ` b ``', FROM)).toEqual([{ kind: 'code', text: 'a ` b' }]);
  });

  it('leaves what it does not know as text, HTML included', () => {
    expect(parseInline('<script>alert(1)</script> **open', FROM)).toEqual([
      { kind: 'text', text: '<script>alert(1)</script> **open' },
    ]);
    expect(parseInline('a `b', FROM)).toEqual([{ kind: 'text', text: 'a `b' }]);
    expect(parseInline('[no target]', FROM)).toEqual([{ kind: 'text', text: '[no target]' }]);
    expect(parseInline('\\*\\* \\`x\\`', FROM)).toEqual([{ kind: 'text', text: '** `x`' }]);
  });

  it('draws a dangerous link as its text, going nowhere', () => {
    expect(parseInline('[click](javascript:alert(1))', FROM)).toEqual([
      { kind: 'link', href: { kind: 'none' }, children: [{ kind: 'text', text: 'click' }] },
    ]);
  });

  it('says the plain words of nested content', () => {
    expect(plainText(parseInline('**a `b` [c](#d)**', FROM))).toBe('a b c');
  });
});

describe('parseMarkdown (#646)', () => {
  it('reads headings with anchors, repeats numbered', () => {
    const blocks = parseMarkdown('# Title\n\n## Tests\n\n### Unit\n\n## Tests\n\n#### Deep', FROM);
    expect(blocks.map((b) => (b.kind === 'heading' ? [b.level, b.id] : b.kind))).toEqual([
      [1, 'title'],
      [2, 'tests'],
      [3, 'unit'],
      [2, 'tests-1'],
      [4, 'deep'],
    ]);
  });

  it('joins a paragraph’s lines and stops it at the next block', () => {
    const blocks = parseMarkdown('one\ntwo\n- item\n\nthree', FROM);
    expect(blocks).toEqual([
      { kind: 'paragraph', content: [{ kind: 'text', text: 'one two' }] },
      { kind: 'list', ordered: false, items: [{ content: [{ kind: 'text', text: 'item' }], children: null }] },
      { kind: 'paragraph', content: [{ kind: 'text', text: 'three' }] },
    ]);
  });

  it('reads nested and numbered lists, and an item’s continued line', () => {
    const [list] = parseMarkdown('1. first\n   still first\n2. second\n  - inner a\n  - inner b\n3. third', FROM);
    expect(list).toEqual({
      kind: 'list',
      ordered: true,
      items: [
        { content: [{ kind: 'text', text: 'first still first' }], children: null },
        {
          content: [{ kind: 'text', text: 'second' }],
          children: {
            kind: 'list',
            ordered: false,
            items: [
              { content: [{ kind: 'text', text: 'inner a' }], children: null },
              { content: [{ kind: 'text', text: 'inner b' }], children: null },
            ],
          },
        },
        { content: [{ kind: 'text', text: 'third' }], children: null },
      ],
    });
  });

  it('keeps a list going over a blank line, and starts a new list when the kind changes', () => {
    const blocks = parseMarkdown('- a\n\n- b\n1. c', FROM);
    expect(blocks.map((b) => (b.kind === 'list' ? [b.ordered, b.items.length] : b.kind))).toEqual([
      [false, 2],
      [true, 1],
    ]);
  });

  it('reads a table, with a pipe inside code and an escaped pipe, and fills short rows', () => {
    const [table] = parseMarkdown('| A | B |\n| --- | :-: |\n| `a|b` | c \\| d |\n| e |', FROM);
    expect(table).toEqual({
      kind: 'table',
      header: [[{ kind: 'text', text: 'A' }], [{ kind: 'text', text: 'B' }]],
      rows: [
        [[{ kind: 'code', text: 'a|b' }], [{ kind: 'text', text: 'c | d' }]],
        [[{ kind: 'text', text: 'e' }], []],
      ],
    });
  });

  it('keeps a fenced code block exactly, Markdown and HTML inside included', () => {
    const [code] = parseMarkdown('```bash\nnpm ci\n# not a heading\n<b>x</b>\n\n  indented\n```\nafter', FROM);
    expect(code).toEqual({ kind: 'code', lang: 'bash', text: 'npm ci\n# not a heading\n<b>x</b>\n\n  indented' });
  });

  it('reads a fence that never closes to the end, and a fence without a language', () => {
    expect(parseMarkdown('```\nopen', FROM)).toEqual([{ kind: 'code', lang: '', text: 'open' }]);
  });

  it('reads a block quote as blocks, and a rule', () => {
    expect(parseMarkdown('> **Note:** one\n> two\n\n---', FROM)).toEqual([
      {
        kind: 'quote',
        blocks: [
          {
            kind: 'paragraph',
            content: [
              { kind: 'strong', children: [{ kind: 'text', text: 'Note:' }] },
              { kind: 'text', text: ' one two' },
            ],
          },
        ],
      },
      { kind: 'rule' },
    ] satisfies Block[]);
  });

  it('reads Windows line ends and an empty document', () => {
    expect(parseMarkdown('a\r\nb', FROM)).toEqual([{ kind: 'paragraph', content: [{ kind: 'text', text: 'a b' }] }]);
    expect(parseMarkdown('', FROM)).toEqual([]);
  });
});

describe('tableOfContents (#646)', () => {
  it('lists level-2 headings with their level-3 headings, and ignores the others', () => {
    const toc = tableOfContents(parseMarkdown('# T\n### Orphan\n## A\n### A1\n#### deep\n## B', FROM));
    expect(toc).toEqual([
      { id: 'a', text: 'A', children: [{ id: 'a1', text: 'A1' }] },
      { id: 'b', text: 'B', children: [] },
    ]);
  });
});
