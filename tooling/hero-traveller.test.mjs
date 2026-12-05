// Tests tooling/hero-traveller.mjs (#595), run by `node --test 'tooling/*.test.mjs'` in `npm run verify`: the committed
// figure is exactly what the generator writes, so it is never edited by hand, and the generator's tree is the approved
// figure's. What the website does with the tree is tested beside it, in apps/web/src/modules/landing.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { LEAN, PREFIX, TARGET, parse, travellerMarkup, travellerSource, travellerTree } from './hero-traveller.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const count = (nodes) => nodes.reduce((n, node) => n + 1 + count(node.children ?? []), 0);

describe('hero-traveller', () => {
  it('wrote the committed figure: the file is exactly what the generator writes now', async () => {
    assert.equal(readFileSync(resolve(ROOT, TARGET), 'utf8'), await travellerSource());
  });

  it('checks the committed figure from the command line', () => {
    const run = spawnSync(process.execPath, ['tooling/hero-traveller.mjs', '--check'], { cwd: ROOT, encoding: 'utf8' });
    assert.equal(run.status, 0, run.stderr);
    assert.match(run.stdout, /is up to date/);
  });

  it('draws the same figure every time, with every id under its prefix', () => {
    assert.equal(travellerMarkup(), travellerMarkup());
    const ids = [...travellerMarkup().matchAll(/id="([^"]+)"/g)].map((m) => m[1]);
    assert.equal(new Set(ids).size, ids.length);
    for (const id of ids) assert.ok(id.startsWith(`${PREFIX}-`), id);
  });

  it('is the approved figure: 180 elements, its grain over the figure leaning 2.5 degrees', () => {
    const tree = travellerTree();
    assert.equal(count(tree), 180);
    assert.deepEqual(
      tree.map((node) => node.tag),
      ['defs', 'g'],
    );
    assert.equal(tree[0].children[0].attrs.id, `${PREFIX}-grain`);
    assert.deepEqual(tree[1].attrs, { filter: `url(#${PREFIX}-grain)` });
    assert.deepEqual(tree[1].children[0].attrs, { transform: `rotate(${LEAN.angle} ${LEAN.x} ${LEAN.y})` });
  });

  it('parses its own markup into elements and attributes, dropping the text between tags', () => {
    assert.deepEqual(parse('<g id="a">\n  <path d="M0 0"/><g><ellipse cx="1"/></g></g>'), [
      {
        tag: 'g',
        attrs: { id: 'a' },
        children: [
          { tag: 'path', attrs: { d: 'M0 0' } },
          { tag: 'g', attrs: {}, children: [{ tag: 'ellipse', attrs: { cx: '1' } }] },
        ],
      },
    ]);
  });
});
