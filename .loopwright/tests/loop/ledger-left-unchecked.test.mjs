import { beforeAll, describe, it, expect } from 'vitest';
import { CODER_DONE, SLOW, coderBrief, dispatchOf, registered, returns, reviewBrief, reviewDone, warm } from './ledger-support.mjs';
import { prompt } from './prompt-facts-support.mjs';
import { coded, commit, prBody, reviewed, taskShop, CHECKOUT } from './ready-support.mjs';

beforeAll(warm, SLOW);

const NOTE = 'The coders and the step reviews of this task did not check these. Check each one, or repeat it in your own Not checked:';

describe('what a branch reviewer is told was left unchecked (A4)', () => {
  it('is what the coders and the step reviews of the task did not check, each once, quoted', async () => {
    const root = await registered();
    await dispatchOf(root, coderBrief(1));
    await returns(root, 'd1', { ...CODER_DONE, notChecked: 'The browser.\n- Two currencies.' });
    await dispatchOf(root, reviewBrief(['d1'], { scope: 'step' }));
    await returns(root, 'd2', reviewDone('approved', { notChecked: 'Two currencies.\nThe fee rounding.' }));
    const text = await prompt(root, reviewBrief(['d1']));
    expect(text).toContain(`${NOTE}\n> The browser. (d1)\n> Two currencies. (d1)\n> The fee rounding. (d2)\n`);
  });

  it('is not said to a step reviewer', async () => {
    const root = await registered();
    await dispatchOf(root, coderBrief(1));
    await returns(root, 'd1', { ...CODER_DONE, notChecked: 'The browser.' });
    expect(await prompt(root, reviewBrief(['d1'], { scope: 'step' }))).not.toContain(NOTE);
  });
});

describe('the Not checked of the PR body (A4)', () => {
  it('has only what the last branch reviews said, since they were told what was left', async () => {
    const root = await taskShop();
    commit(root, CHECKOUT);
    await reviewed(root, await coded(root), { notChecked: 'The fee rounding.' });
    expect((await prBody(root)).out).toContain('## Not checked\n\n- The fee rounding. (Otto, reviewer, d2)\n\nDispatches: 2, fix rounds: 0\n');
  });

  it('has all of what was said while no branch review is done', async () => {
    const root = await taskShop();
    commit(root, CHECKOUT);
    await coded(root);
    expect((await prBody(root)).out).toContain('## Not checked\n\n- The browser. (Vera, coder, d1)\n\nDispatches: 1, fix rounds: 0\n');
  });
});
