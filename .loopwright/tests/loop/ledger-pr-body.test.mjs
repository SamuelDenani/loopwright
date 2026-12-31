import { beforeAll, describe, it, expect } from 'vitest';
import { A1, A2, SLOW, ledger, taskOf, warm } from './ledger-support.mjs';
import { callLoop } from './support.mjs';
import { MET, commit, coded, prBody, reviewed, taskShop } from './ready-support.mjs';

beforeAll(warm, SLOW);

const RULING = { task: 61, question: 'Cents or euros?\nOr both?', decision: 'Cents.', by: 'author', costIfWrong: 'A migration of every price.' };
const cells = (row) => row.split(/(?<!\\)\|/).length;

/** Two rounds, and a ruling: a coder that did not check the browser, and a review that did not check two currencies. */
async function twoRounds(task = taskOf(61)) {
  const root = await taskShop(task);
  commit(root, { 'src/checkout/place.ts': 'export type Cents = number;\nexport const fee = 1;\n' });
  const coder = await coded(root);
  await reviewed(root, coder, { notChecked: 'The browser.\n- Gift cards of two currencies.' });
  expect((await ledger(root, 'ruling', RULING)).code).toBe(0);
  return root;
}

describe('loop pr-body', () => {
  it('prints the criteria with what was run and seen and by whom, then the rulings with what a wrong one costs, then what the branch reviews did not check, then the dispatches and fix rounds (A3)', async () => {
    const { code, out } = await prBody(await twoRounds());
    expect(code).toBe(0);
    expect(out.split('\n')).toEqual([
      '<!-- loop pr-body -->',
      '## Approval',
      '',
      '- Text and criteria: approved by a person, "octocat" ("answered in the /grill-rfc session, 2026-12-31").',
      '- Plan: no plan.',
      '',
      '## Criteria',
      '',
      '| Criterion | What I ran | What I saw | By |',
      '|---|---|---|---|',
      '| **A1** Pay with a gift card → The total drops by its value | npm test -- A1 | A1 ok | Otto, branch review of checkout (d2) |',
      '| **A2** Pay with an empty card → The order is refused | npm test -- A2 | A2 ok | Otto, branch review of checkout (d2) |',
      '',
      '## Rulings',
      '',
      '- **Cents or euros? Or both?** Cents. Decided by the author. If wrong: A migration of every price.',
      '',
      '## Not checked',
      '',
      '- The browser. (Otto, reviewer, d2)',
      '- Gift cards of two currencies. (Otto, reviewer, d2)',
      '',
      'Dispatches: 2, fix rounds: 0',
      '<!-- /loop pr-body -->',
    ]);
  });
});

describe('loop pr-body, for a task with nothing on record', () => {
  it('writes what is missing as missing, and refuses nothing', async () => {
    const root = await taskShop();
    const { code, out } = await prBody(root);
    expect(code).toBe(0);
    expect(out.split('\n')).toEqual([
      '<!-- loop pr-body -->',
      '## Approval',
      '',
      '- Text and criteria: approved by a person, "octocat" ("answered in the /grill-rfc session, 2026-12-31").',
      '- Plan: no plan.',
      '',
      '## Criteria',
      '',
      '| Criterion | What I ran | What I saw | By |',
      '|---|---|---|---|',
      '| **A1** Pay with a gift card → The total drops by its value | missing | missing | no branch review answers it |',
      '| **A2** Pay with an empty card → The order is refused | missing | missing | no branch review answers it |',
      '',
      '## Rulings',
      '',
      'None.',
      '',
      '## Not checked',
      '',
      'Nothing was recorded.',
      '',
      'Dispatches: 0, fix rounds: 0',
      '<!-- /loop pr-body -->',
    ]);
  });
});

describe('loop pr-body, for what the reviews said', () => {
  it('reads the last review of each area, and says a criterion that a review did not meet', async () => {
    const root = await taskShop();
    commit(root, { 'src/checkout/place.ts': 'export const fee = 1;\n' });
    const coder = await coded(root);
    await reviewed(root, coder, { verdict: 'changes', answers: [MET('A1'), MET('A2', { met: false, showed: 'FAIL: negative total' })] });
    const rows = (await prBody(root)).out.split('\n').filter((row) => row.startsWith('| **A'));
    expect(rows[1]).toBe('| **A2** Pay with an empty card → The order is refused | npm test -- A2 | NOT MET: FAIL: negative total | Otto, branch review of checkout (d2) |');
  });
});

describe('loop pr-body, for a criterion that two reviews answer', () => {
  it('shows a criterion that two reviews answer once for each of them', async () => {
    const root = await taskShop();
    commit(root, { 'src/checkout/place.ts': 'export const fee = 1;\n', 'src/catalog/price.ts': 'export const price = 2;\n' });
    const coder = await coded(root);
    await reviewed(root, coder, { criteria: [A1, A2] });
    await reviewed(root, coder, { area: 'catalog', paths: ['src/catalog/price.ts'], criteria: [A1] });
    const rows = (await prBody(root)).out.split('\n').filter((row) => row.startsWith('| **A1'));
    expect(rows.map((row) => row.split(' | ').at(-1))).toEqual(['Otto, branch review of checkout (d2) |', 'Inês, branch review of catalog (d3) |']);
  });
});

describe('loop pr-body, for text that could break it', () => {
  it('keeps a pipe or a line break of any text inside its cell, so that the table stays one', async () => {
    const root = await twoRounds(taskOf(61, { criteria: [{ ...A1, action: 'Pay | with a card' }, A2] }));
    const answers = [MET('A1', { ran: 'echo a | grep a\nthen more', showed: 'x|y\r\nz' }), MET('A2')];
    commit(root, { 'src/checkout/totals.ts': 'export const zero = 1;\n' });
    await reviewed(root, await coded(root), { answers, reason: 'again' });
    const table = (await prBody(root)).out.split('\n').filter((row) => row.startsWith('|'));
    expect(table).toHaveLength(4);
    expect(new Set(table.map(cells))).toEqual(new Set([6]));
    expect(table[2]).toContain('Pay \\| with a card');
    expect(table[2]).toContain('echo a \\| grep a then more');
  });

  it('says a line once, as the branch review that repeated it', async () => {
    const root = await taskShop();
    commit(root, { 'src/checkout/place.ts': 'export const fee = 1;\n' });
    await reviewed(root, await coded(root), { notChecked: 'The browser.' });
    const lines = (await prBody(root)).out.split('\n').filter((row) => row.includes('The browser'));
    expect(lines).toEqual(['- The browser. (Otto, reviewer, d2)']);
  });

  it('is usage with no --task, and says so when the task is not in the ledger', async () => {
    const root = await taskShop();
    expect((await callLoop(['pr-body', '--rfc', '12'], { root })).code).toBe(2);
    const { code, out } = await callLoop(['pr-body', '--rfc', '12', '--task', '99'], { root });
    expect([code, out]).toEqual([0, 'Task #99 is not registered in the ledger of RFC 12.']);
  });
});
