/**
 * A small, strict reader of the Markdown the console shows (#646): the technical document, `docs/TECHNICAL.md`, which
 * is written for GitHub and drawn in the console from the same text. It knows only what that document uses: headings
 * (levels 1 to 4), paragraphs, bullet and numbered lists (nested by two spaces), tables, fenced code blocks, block
 * quotes and a horizontal rule; inline code, bold and links. Anything else is kept as plain text, never as HTML: the
 * site never renders raw HTML (ADR-0014), so the console draws these blocks as React elements.
 */

/** A run of text inside a block. */
export type Inline =
  | { readonly kind: 'text'; readonly text: string }
  | { readonly kind: 'code'; readonly text: string }
  | { readonly kind: 'strong'; readonly children: readonly Inline[] }
  | { readonly kind: 'link'; readonly href: DocLink; readonly children: readonly Inline[] };

/**
 * Where a link goes, decided by {@link resolveDocLink}: an anchor on the same page, a page on the web (`https:` and
 * `mailto:` only), or nowhere, for a target the console refuses to follow (such as `javascript:`), drawn as text.
 */
export type DocLink =
  | { readonly kind: 'anchor'; readonly id: string }
  | { readonly kind: 'external'; readonly url: string }
  | { readonly kind: 'none' };

/** One item of a list, with the list nested under it, if any. */
export type ListItem = { readonly content: readonly Inline[]; readonly children: ListBlock | null };

/** A bullet (`-`) or numbered (`1.`) list. */
export type ListBlock = { readonly kind: 'list'; readonly ordered: boolean; readonly items: readonly ListItem[] };

/** A block of the document, in reading order. */
export type Block =
  | {
      readonly kind: 'heading';
      readonly level: 1 | 2 | 3 | 4;
      readonly id: string;
      readonly content: readonly Inline[];
    }
  | { readonly kind: 'paragraph'; readonly content: readonly Inline[] }
  | ListBlock
  | {
      readonly kind: 'table';
      readonly header: readonly (readonly Inline[])[];
      readonly rows: readonly (readonly (readonly Inline[])[])[];
    }
  | { readonly kind: 'code'; readonly lang: string; readonly text: string }
  | { readonly kind: 'quote'; readonly blocks: readonly Block[] }
  | { readonly kind: 'rule' };

/** The repository the document's relative links point into, on its default branch. */
export const REPOSITORY_BLOB = 'https://github.com/pirdehi/xomoni/blob/main/';

/**
 * Where `href`, written in the Markdown file at `fromPath` (repository-relative, such as `docs/TECHNICAL.md`), goes.
 * A `#anchor` stays on the page; `https:` and `mailto:` go as written; a relative path goes to that file on GitHub,
 * resolved against the file's folder and kept inside the repository; anything else (`http:`, `javascript:`, `data:`, a
 * path climbing out of the repository) goes nowhere.
 */
export function resolveDocLink(href: string, fromPath: string): DocLink {
  const target = href.trim();
  if (target.startsWith('#')) return target.length > 1 ? { kind: 'anchor', id: target.slice(1) } : { kind: 'none' };
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(target)?.[1]?.toLowerCase();
  if (scheme !== undefined) {
    if (scheme === 'https' || scheme === 'mailto') return { kind: 'external', url: target };
    return { kind: 'none' };
  }
  if (target === '' || target.startsWith('/') || target.startsWith('\\')) return { kind: 'none' };
  const [path = '', ...rest] = target.split('#');
  const anchor = rest.length > 0 ? `#${rest.join('#')}` : '';
  const parts = fromPath.split('/').slice(0, -1);
  for (const part of path.split('/')) {
    if (part === '' || part === '.') continue;
    if (part === '..') {
      if (parts.length === 0) return { kind: 'none' };
      parts.pop();
    } else parts.push(part);
  }
  return { kind: 'external', url: `${REPOSITORY_BLOB}${parts.join('/')}${anchor}` };
}

/**
 * A heading's anchor as GitHub makes it, so a `#link` works the same on GitHub and in the console: lowercase, with
 * everything but letters, digits, spaces, hyphens and underscores dropped, and each space a hyphen.
 */
export function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s_-]/gu, '')
    .replace(/\s/g, '-');
}

/** The plain words of some inline content, for a heading's anchor and accessible names. */
export function plainText(content: readonly Inline[]): string {
  return content
    .map((part) => (part.kind === 'text' || part.kind === 'code' ? part.text : plainText(part.children)))
    .join('');
}

/** The inline content of `text`: inline code first, then links and bold, the rest as text. */
export function parseInline(text: string, fromPath: string): Inline[] {
  const out: Inline[] = [];
  let buffer = '';
  const flush = () => {
    if (buffer) out.push({ kind: 'text', text: buffer });
    buffer = '';
  };
  let i = 0;
  while (i < text.length) {
    const rest = text.slice(i);
    if (rest.startsWith('\\') && rest.length > 1 && /[\\`*_[\]()#|<>-]/.test(rest[1] ?? '')) {
      buffer += rest.charAt(1);
      i += 2;
      continue;
    }
    if (rest.startsWith('`')) {
      const ticks = /^`+/.exec(rest)?.[0] ?? '`';
      const end = rest.indexOf(ticks, ticks.length);
      if (end > 0) {
        flush();
        const inner = rest.slice(ticks.length, end);
        out.push({ kind: 'code', text: ticks.length > 1 ? inner.trim() : inner });
        i += end + ticks.length;
        continue;
      }
    }
    if (rest.startsWith('**')) {
      const end = rest.indexOf('**', 2);
      if (end > 2) {
        flush();
        out.push({ kind: 'strong', children: parseInline(rest.slice(2, end), fromPath) });
        i += end + 2;
        continue;
      }
    }
    if (rest.startsWith('[')) {
      const link = /^\[((?:[^\][]|\[[^\]]*\])*)\]\(([^()\s]*(?:\([^()]*\)[^()\s]*)*)(?:\s+"[^"]*")?\)/.exec(rest);
      if (link) {
        flush();
        out.push({
          kind: 'link',
          href: resolveDocLink(link[2] ?? '', fromPath),
          children: parseInline(link[1] ?? '', fromPath),
        });
        i += link[0].length;
        continue;
      }
    }
    buffer += text.charAt(i);
    i += 1;
  }
  flush();
  return out;
}

const HEADING = /^(#{1,4})\s+(.+?)\s*#*\s*$/;
const FENCE = /^(\s*)(`{3,}|~{3,})\s*([\w+-]*)\s*$/;
const BULLET = /^(\s*)[-*+]\s+(.*)$/;
const NUMBERED = /^(\s*)\d+[.)]\s+(.*)$/;
const TABLE_DIVIDER = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/;
const RULE = /^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/;

/** The cells of one table row, without the outer pipes; `\|` stays inside its cell. */
function cells(line: string): string[] {
  const trimmed = line
    .trim()
    .replace(/^\|/, '')
    .replace(/(?<!\\)\|$/, '');
  const out: string[] = [];
  let cell = '';
  let inCode = false;
  for (let i = 0; i < trimmed.length; i += 1) {
    const ch = trimmed.charAt(i);
    if (ch === '\\' && trimmed[i + 1] === '|') {
      cell += '|';
      i += 1;
    } else if (ch === '`') {
      inCode = !inCode;
      cell += ch;
    } else if (ch === '|' && !inCode) {
      out.push(cell.trim());
      cell = '';
    } else cell += ch;
  }
  out.push(cell.trim());
  return out;
}

/** Whether `line` starts a block other than a paragraph, so a paragraph ends before it. */
function startsBlock(line: string, next: string | undefined): boolean {
  return (
    HEADING.test(line) ||
    FENCE.test(line) ||
    BULLET.test(line) ||
    NUMBERED.test(line) ||
    RULE.test(line) ||
    line.trimStart().startsWith('>') ||
    (line.includes('|') && next !== undefined && TABLE_DIVIDER.test(next))
  );
}

/** The width of a line's leading spaces, a tab counting as four. */
const indentOf = (line: string) => (/^\s*/.exec(line)?.[0] ?? '').replace(/\t/g, '    ').length;

/**
 * Reads a list starting at `lines[start]`, whose items sit at `indent`. Returns the list and the line after it. A line
 * indented deeper continues the item above it, or starts a list nested in it.
 */
function readList(lines: readonly string[], start: number, fromPath: string): { list: ListBlock; next: number } {
  const first = lines[start] ?? '';
  const indent = indentOf(first);
  const ordered = !BULLET.test(first) && NUMBERED.test(first);
  const items: { content: string; children: ListBlock | null }[] = [];
  let i = start;
  while (i < lines.length) {
    const line = lines[i] ?? '';
    if (line.trim() === '') {
      const after = lines[i + 1];
      if (after !== undefined && indentOf(after) >= indent && (BULLET.test(after) || NUMBERED.test(after))) {
        i += 1;
        continue;
      }
      break;
    }
    const lineIndent = indentOf(line);
    const marker = BULLET.exec(line) ?? NUMBERED.exec(line);
    if (marker && lineIndent === indent) {
      if (ordered !== (!BULLET.test(line) && NUMBERED.test(line))) break;
      items.push({ content: marker[2] ?? '', children: null });
      i += 1;
    } else if (marker && lineIndent > indent && items.length > 0) {
      const nested = readList(lines, i, fromPath);
      const last = items[items.length - 1];
      if (last) last.children = nested.list;
      i = nested.next;
    } else if (lineIndent > indent && items.length > 0) {
      const last = items[items.length - 1];
      if (last) last.content += ` ${line.trim()}`;
      i += 1;
    } else break;
  }
  return {
    list: {
      kind: 'list',
      ordered,
      items: items.map((item) => ({ content: parseInline(item.content, fromPath), children: item.children })),
    },
    next: i,
  };
}

/**
 * The blocks of `markdown`, a document at `fromPath` (repository-relative, for its relative links). Headings get
 * GitHub's anchors, with `-1`, `-2` and so on after a repeat.
 */
export function parseMarkdown(markdown: string, fromPath: string): Block[] {
  const seen = new Map<string, number>();
  const anchor = (text: string) => {
    const base = slugify(text);
    const count = seen.get(base) ?? 0;
    seen.set(base, count + 1);
    return count === 0 ? base : `${base}-${count}`;
  };
  const read = (lines: readonly string[]): Block[] => {
    const blocks: Block[] = [];
    let i = 0;
    while (i < lines.length) {
      const line = lines[i] ?? '';
      if (line.trim() === '') {
        i += 1;
        continue;
      }
      const fence = FENCE.exec(line);
      if (fence) {
        const close = fence[2] ?? '```';
        const body: string[] = [];
        i += 1;
        while (i < lines.length && !(lines[i] ?? '').trim().startsWith(close)) {
          body.push(lines[i] ?? '');
          i += 1;
        }
        i += 1;
        const strip = fence[1]?.length ?? 0;
        blocks.push({
          kind: 'code',
          lang: fence[3] ?? '',
          text: body.map((l) => l.slice(Math.min(strip, indentOf(l)))).join('\n'),
        });
        continue;
      }
      const heading = HEADING.exec(line);
      if (heading) {
        const content = parseInline(heading[2] ?? '', fromPath);
        const level = (heading[1]?.length ?? 1) as 1 | 2 | 3 | 4;
        blocks.push({ kind: 'heading', level, id: anchor(plainText(content)), content });
        i += 1;
        continue;
      }
      if (RULE.test(line)) {
        blocks.push({ kind: 'rule' });
        i += 1;
        continue;
      }
      if (line.trimStart().startsWith('>')) {
        const quoted: string[] = [];
        while (i < lines.length && (lines[i] ?? '').trimStart().startsWith('>')) {
          quoted.push((lines[i] ?? '').trimStart().replace(/^>\s?/, ''));
          i += 1;
        }
        blocks.push({ kind: 'quote', blocks: read(quoted) });
        continue;
      }
      if (line.includes('|') && TABLE_DIVIDER.test(lines[i + 1] ?? '')) {
        const header = cells(line).map((cell) => parseInline(cell, fromPath));
        const rows: Inline[][][] = [];
        i += 2;
        while (i < lines.length && (lines[i] ?? '').includes('|') && (lines[i] ?? '').trim() !== '') {
          const row = cells(lines[i] ?? '');
          rows.push(header.map((_, column) => parseInline(row[column] ?? '', fromPath)));
          i += 1;
        }
        blocks.push({ kind: 'table', header, rows });
        continue;
      }
      if (BULLET.test(line) || NUMBERED.test(line)) {
        const { list, next } = readList(lines, i, fromPath);
        blocks.push(list);
        i = next;
        continue;
      }
      const paragraph: string[] = [line.trim()];
      i += 1;
      while (i < lines.length && (lines[i] ?? '').trim() !== '' && !startsBlock(lines[i] ?? '', lines[i + 1])) {
        paragraph.push((lines[i] ?? '').trim());
        i += 1;
      }
      blocks.push({ kind: 'paragraph', content: parseInline(paragraph.join(' '), fromPath) });
    }
    return blocks;
  };
  return read(markdown.replace(/\r\n?/g, '\n').split('\n'));
}

/** One entry of a document's contents: a level-2 heading, with the level-3 headings under it. */
export type TocEntry = {
  readonly id: string;
  readonly text: string;
  readonly children: readonly { readonly id: string; readonly text: string }[];
};

/** The document's contents, from its level-2 and level-3 headings, in order. */
export function tableOfContents(blocks: readonly Block[]): TocEntry[] {
  const toc: { id: string; text: string; children: { id: string; text: string }[] }[] = [];
  for (const block of blocks) {
    if (block.kind !== 'heading') continue;
    const entry = { id: block.id, text: plainText(block.content) };
    if (block.level === 2) toc.push({ ...entry, children: [] });
    else if (block.level === 3) toc[toc.length - 1]?.children.push(entry);
  }
  return toc;
}
