import { beforeAll, describe, it, expect } from 'vitest';
import { SLOW, warm } from './ledger-support.mjs';
import { commit, ready, taskShop } from './ready-support.mjs';

beforeAll(warm, SLOW);

describe('the file that is named for an area with no review', () => {
  it('is the first of the area, in order, and not the last', async () => {
    const root = await taskShop();
    commit(root, { 'src/catalog/list.ts': 'export const list = [1];\n', 'src/catalog/price.ts': 'export const price = 3;\n', 'src/catalog/more.ts': 'x\n' });
    expect((await ready(root)).out.split('\n')[0]).toBe('REFUSED ready: area catalog has no branch review, and the diff touches it (src/catalog/list.ts)');
  });
});
