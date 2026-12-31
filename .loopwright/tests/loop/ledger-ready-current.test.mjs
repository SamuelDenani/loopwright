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

describe('the files that make a tree not clean, for what git shows beside them', () => {
  it('are not followed by "and 0 more" when there are five, and show a folder that is not known by its files', async () => {
    const { root } = await finished();
    writeFiles(root, { 'f1.txt': 'x\n', 'f2.txt': 'x\n', 'f3.txt': 'x\n', 'newdir/b.txt': 'x\n', 'newdir/a.txt': 'x\n' });
    expect(treeLine((await ready(root)).out)).toEqual(['REFUSED ready: the tree is not clean: f1.txt, f2.txt, f3.txt, newdir/a.txt, newdir/b.txt']);
  });

  it('give both names of a rename that git shows in its second column, with intent to add', async () => {
    const { root } = await finished();
    renameSync(join(root, 'src/checkout/totals.ts'), join(root, 'src/checkout/sums.ts'));
    git(root, 'add', '-N', 'src/checkout/sums.ts');
    expect(treeLine((await ready(root)).out)).toEqual(['REFUSED ready: the tree is not clean: src/checkout/sums.ts, src/checkout/totals.ts']);
  });

  it.each([['staged', ['add', '-A']], ['with intent to add', ['add', '-N', 'src/checkout/copy.ts']]])('give a copy, %s, once for the file that it was copied from', async (_, add) => {
    const { root } = await finished();
    git(root, 'config', 'status.renames', 'copies');
    writeFiles(root, { 'src/checkout/place.ts': `${CHECKOUT['src/checkout/place.ts']}export const more = 2;\n`, 'src/checkout/copy.ts': `${CHECKOUT['src/checkout/place.ts']}export const more = 2;\n` });
    git(root, ...add);
    expect(treeLine((await ready(root)).out)).toEqual(['REFUSED ready: the tree is not clean: src/checkout/copy.ts, src/checkout/place.ts']);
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
