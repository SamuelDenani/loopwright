import { beforeAll, describe, it, expect } from 'vitest';
import { A1, A2, SLOW, dispatchOf, coderBrief, ledger, returns, taskOf, warm } from './ledger-support.mjs';
import { callLoop, git, writeFiles } from './support.mjs';
import { CATALOG, MET, commit, coded, ready, reviewed, taskShop } from './ready-support.mjs';

beforeAll(warm, SLOW);

const CHECKOUT = { 'src/checkout/place.ts': 'export type Cents = number;\nexport const fee = 1;\n' };
const BOTH = { ...CHECKOUT, 'src/catalog/price.ts': 'export const price = 2;\n' };
const head = (root) => git(root, 'rev-parse', 'HEAD').trim();

/** Work on checkout, committed, coded and reviewed with every criterion met. */
async function done() {
  const root = await taskShop();
  commit(root, CHECKOUT);
  const coder = await coded(root);
  await reviewed(root, coder);
  return { root, coder };
}

describe('loop ready', () => {
  it('is 0 when the one area that the diff touches has an approved branch review of this commit that answers every criterion', async () => {
    const { root } = await done();
    const { code, out } = await ready(root);
    expect([code, out]).toEqual([0, `ready: task #61 on ${head(root).slice(0, 7)}, every criterion met by the branch reviews of checkout (d2)`]);
  });

  it('says which area has no review, when one reviewer judged a branch that touches two (A2)', async () => {
    const root = await taskShop();
    commit(root, BOTH);
    const coder = await coded(root);
    await reviewed(root, coder);
    const { code, out } = await ready(root);
    expect(code).toBe(1);
    expect(out).toBe('REFUSED ready: area catalog has no branch review, and the diff touches it (src/catalog/price.ts)');
  });

  it('is 0 once each area has its own, and the criteria are answered between them', async () => {
    const root = await taskShop();
    commit(root, BOTH);
    const coder = await coded(root);
    await reviewed(root, coder, { criteria: [A1] });
    expect((await ready(root)).out).toContain('area catalog has no branch review');
    await reviewed(root, coder, { ...CATALOG, criteria: [A2] });
    expect((await ready(root)).code).toBe(0);
  });
});

describe('loop ready, for what changed since the review', () => {
  it('refuses a commit made after the review, naming the old commit and the new one (A4)', async () => {
    const { root } = await done();
    const old = head(root);
    commit(root, { 'src/checkout/totals.ts': 'export const zero = 1;\n' }, 'one more');
    const { code, out } = await ready(root);
    expect([code, out]).toEqual([1, `REFUSED ready: the branch review of checkout (d2) was made on ${old.slice(0, 7)}, and HEAD is ${head(root).slice(0, 7)}`]);
  });

  it('refuses a last review that asked for changes, even when an older one approved', async () => {
    const { root, coder } = await done();
    await reviewed(root, coder, { reason: 'one more look', verdict: 'changes', answers: [MET('A1'), { ...MET('A2'), met: false, showed: 'FAIL' }] });
    const { out } = await ready(root);
    expect(out.split('\n')).toEqual([
      'REFUSED ready: the last branch review of checkout (d3) asked for changes',
      'REFUSED ready: criterion A2 is not answered as met by the branch reviews of the areas that the diff touches',
    ]);
  });

  it('refuses a criterion that no review answered as met, and names it', async () => {
    const root = await taskShop();
    commit(root, CHECKOUT);
    await reviewed(root, await coded(root), { criteria: [A1] });
    expect((await ready(root)).out).toBe('REFUSED ready: criterion A2 is not answered as met by the branch reviews of the areas that the diff touches');
  });
});

describe('loop ready, for the areas that the diff touches', () => {
  it('ignores a review of an area that the diff does not touch, and does not count its criteria', async () => {
    const root = await taskShop();
    commit(root, CHECKOUT);
    const coder = await coded(root);
    await reviewed(root, coder, { criteria: [A1] });
    await reviewed(root, coder, { ...CATALOG, criteria: [A2] });
    const { out } = await ready(root);
    expect(out).toBe('REFUSED ready: criterion A2 is not answered as met by the branch reviews of the areas that the diff touches');
  });

  it('needs no review for an area with only shared files, and needs one for what no area owns', async () => {
    const { root } = await done();
    commit(root, { 'package-lock.json': '{"changed":true}\n' }, 'lock');
    expect((await ready(root)).out).toContain('was made on');
    const again = await taskShop();
    commit(again, { ...CHECKOUT, 'package-lock.json': '{"changed":true}\n' });
    await reviewed(again, await coded(again));
    expect((await ready(again)).code).toBe(0);
    commit(again, { 'README.md': '# shop, changed\n' }, 'docs');
    expect((await ready(again)).out).toContain('area rest has no branch review, and the diff touches it (README.md)');
  });
});

describe('loop ready, for what is not finished', () => {
  it('refuses a tree that is not clean, a file that is not committed or one that git does not know', async () => {
    const { root } = await done();
    writeFiles(root, { 'src/checkout/place.ts': 'edited\n', 'src/checkout/new.ts': 'x\n' });
    expect((await ready(root)).out).toBe('REFUSED ready: the tree is not clean: src/checkout/place.ts, src/checkout/new.ts');
  });
});

describe('loop ready, for what is still open', () => {
  it('refuses a dispatch that is still open', async () => {
    const { root } = await done();
    await dispatchOf(root, coderBrief(2));
    expect((await ready(root)).out).toBe('REFUSED ready: d3 (coder Vera · checkout) is still open: step 2 of 3');
  });

  it('refuses a question or a block that nobody ruled on, and is 0 again once its dispatch has a ruling', async () => {
    const { root } = await done();
    await dispatchOf(root, coderBrief(2));
    await returns(root, 'd3', { outcome: 'blocked', waitsFor: 'The API schema.' });
    expect((await ready(root)).out).toBe('REFUSED ready: d3 blocked waits for a ruling: The API schema.');
    const ruling = { task: 61, dispatch: 'd3', question: 'Wait?', decision: 'No.', by: 'author', costIfWrong: 'A day.' };
    expect((await ledger(root, 'ruling', ruling)).code).toBe(0);
    expect((await ready(root)).code).toBe(0);
  });
});

describe('loop ready, for what it is asked', () => {
  it('is usage with no --task, with a task that is not whole, and with something else', async () => {
    const { root } = await done();
    for (const argv of [['--rfc', '12'], ['--rfc', '12', '--task', '6.1'], ['--rfc', '12', '--task', '61', 'x'], ['--task', '61']]) {
      expect((await callLoop(['ready', ...argv], { root })).code, argv.join(' ')).toBe(2);
    }
  });

  it('refuses a task that is not in the ledger, and says so', async () => {
    const { root } = await done();
    const { code, out } = await callLoop(['ready', '--rfc', '12', '--task', '99'], { root });
    expect([code, out]).toEqual([1, 'REFUSED ready: task #99 is not registered in the ledger of RFC 12']);
  });

  it('says every reason at once, not the first', async () => {
    const root = await taskShop(taskOf(61));
    commit(root, BOTH);
    const coder = await coded(root);
    await reviewed(root, coder, { criteria: [A1] });
    commit(root, { 'src/checkout/totals.ts': 'export const zero = 1;\n' }, 'later');
    writeFiles(root, { 'stray.txt': 'x\n' });
    await dispatchOf(root, coderBrief(2));
    const { code, out } = await ready(root);
    expect(code).toBe(1);
    expect(out.split('\n').map((one) => one.replace(/[0-9a-f]{7}/g, 'H'))).toEqual([
      'REFUSED ready: area catalog has no branch review, and the diff touches it (src/catalog/price.ts)',
      'REFUSED ready: the branch review of checkout (d2) was made on H, and HEAD is H',
      'REFUSED ready: area rest has no branch review, and the diff touches it (stray.txt)',
      'REFUSED ready: criterion A2 is not answered as met by the branch reviews of the areas that the diff touches',
      'REFUSED ready: the tree is not clean: stray.txt',
      'REFUSED ready: d3 (coder Vera · checkout) is still open: step 2 of 3',
    ]);
  });
});
