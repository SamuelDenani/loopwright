import { beforeAll, describe, it, expect } from 'vitest';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { SLOW, warm } from './ledger-support.mjs';
import { git } from './support.mjs';
import { coded, commit, prBody, reviewed, taskShop, CHECKOUT } from './ready-support.mjs';

beforeAll(warm, SLOW);

const NOTE = "<!-- Not checked has everyone's: git could not say what the diff touches. Run loop ready to see why. -->";

/** A task whose branch review is done, and a folder in which `loop ready` cannot answer. */
async function broken(how, { review = true } = {}) {
  const root = await taskShop();
  commit(root, CHECKOUT);
  const coder = await coded(root);
  if (review) await reviewed(root, coder, { notChecked: 'The fee rounding.' });
  how(root);
  return root;
}

const mapBroken = (root) => writeFileSync(join(root, '.loopwright/map.yml'), 'areas: [unclosed\n  - : :\n');
const baseGone = (root) => git(root, 'branch', '-m', 'main', 'elsewhere');

describe('the PR body when git cannot say what the diff touches', () => {
  it.each([['a map that does not parse', mapBroken], ['a base that is gone', baseGone]])('keeps everyone\'s items, says so in a fixed sentence, has nothing of this machine and exits 0, for %s', async (_, how) => {
    const root = await broken(how);
    const { code, out } = await prBody(root);
    expect(code).toBe(0);
    expect(out).toContain('- The browser. (Vera, coder, d1)');
    expect(out).toContain('- The fee rounding. (Otto, reviewer, d2)');
    expect(out).toContain(NOTE);
    expect(out.split('\n').filter((one) => one.startsWith('<!--') && one !== '<!-- loop pr-body -->' && one !== '<!-- /loop pr-body -->')).toEqual([NOTE]);
    for (const folder of [root, git(root, 'rev-parse', '--show-toplevel').trim()]) expect(out).not.toContain(folder);
  });

  it('does not ask git, and says nothing of it, while no branch review exists', async () => {
    const root = await broken(mapBroken, { review: false });
    const { code, out } = await prBody(root);
    expect(code).toBe(0);
    expect(out).toContain('- The browser. (Vera, coder, d1)');
    expect(out).not.toContain('git could not say');
  });
});
