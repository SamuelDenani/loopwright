import { beforeAll, describe, it, expect } from 'vitest';
import { renameSync } from 'node:fs';
import { join } from 'node:path';
import { A1, A2, SLOW, dispatchOf, returns, reviewBrief, reviewDone, warm } from './ledger-support.mjs';
import { git, writeFiles } from './support.mjs';
import { CHECKOUT, MET, commit, coded, finished, ready, taskShop } from './ready-support.mjs';

beforeAll(warm, SLOW);

const head = (root) => git(root, 'rev-parse', 'HEAD').trim();
const treeLine = (out) => out.split('\n').filter((line) => line.startsWith('REFUSED ready: the tree'));

describe('the commit that a review was made on', () => {
  it('is the one that its dispatch was on, and not the one that was HEAD when it came back', async () => {
    const root = await taskShop();
    commit(root, CHECKOUT);
    const coder = await coded(root);
    const old = head(root);
    expect((await dispatchOf(root, reviewBrief([coder], { criteria: [A1, A2] }))).code).toBe(0);
    commit(root, { 'src/checkout/totals.ts': 'export const zero = 1;\n' }, 'lands while the review is out');
    const answers = [MET('A1'), MET('A2')];
    expect((await returns(root, 'd2', reviewDone('approved', { criteria: answers }))).code).toBe(0);
    const { code, out } = await ready(root);
    expect([code, out]).toEqual([1, `REFUSED ready: the branch review of checkout (d2) was made on ${old.slice(0, 7)}, and HEAD is ${head(root).slice(0, 7)}`]);
  });
});

describe('the files that make a tree not clean', () => {
  it('are the first five by name and then how many more, so that a long list stays short', async () => {
    const { root } = await finished();
    writeFiles(root, Object.fromEntries([1, 2, 3, 4, 5, 6, 7].map((n) => [`f${n}.txt`, 'x\n'])));
    expect(treeLine((await ready(root)).out)).toEqual(['REFUSED ready: the tree is not clean: f1.txt, f2.txt, f3.txt, f4.txt, f5.txt, and 2 more']);
  });

  it('are names and nothing else, the same for each line: an edit, a rename with both of its names, and an accent as it is written', async () => {
    const { root } = await finished();
    writeFiles(root, { 'src/checkout/place.ts': 'edited\n', 'src/checkout/é.ts': 'x\n' });
    git(root, 'mv', 'src/checkout/totals.ts', 'src/checkout/sums.ts');
    expect(treeLine((await ready(root)).out)).toEqual(['REFUSED ready: the tree is not clean: src/checkout/place.ts, src/checkout/sums.ts, src/checkout/totals.ts, src/checkout/é.ts']);
  });

  it('keep the space that begins the name of the first file that is not known', async () => {
    const { root } = await finished();
    writeFiles(root, { ' lead.txt': 'x\n' });
    expect(treeLine((await ready(root)).out)).toEqual(['REFUSED ready: the tree is not clean:  lead.txt']);
  });
});

describe('loop ready, with no map', () => {
  it('is refused, and says to onboard first', async () => {
    const { root } = await finished();
    renameSync(join(root, '.loopwright/map.yml'), join(root, '.loopwright/map.gone'));
    const { code, out } = await ready(root);
    expect([code, out]).toEqual([1, 'REFUSED ready: there is no .loopwright/map.yml: run /onboard first']);
  });
});
