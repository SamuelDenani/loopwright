import { appendFileSync, writeFileSync } from 'node:fs';
import { beforeAll, describe, it, expect } from 'vitest';
import { briefOf } from './brief-support.mjs';
import { EVIDENCE, SLOW, coderBrief, dispatchOf, ledger, ledgerFile, returns, taskOf, textOf, warm } from './ledger-support.mjs';
import { CHECKOUT, MET, commit, coded, prBody, reviewed, taskShop } from './ready-support.mjs';

beforeAll(warm, SLOW);

const rows = (out) => out.split('\n').filter((line) => line.startsWith('| **A1'));
const withReview = async (answers, extra = {}) => {
  const root = await taskShop();
  commit(root, CHECKOUT);
  await reviewed(root, await coded(root), { answers, ...extra });
  return root;
};

describe('a cell of the table', () => {
  it('shows a backslash that comes before a pipe, and so is not taken for the escape of it', async () => {
    const root = await withReview([MET('A1', { ran: 'echo a\\|b and a\\\\|c' }), MET('A2')]);
    expect(rows((await prBody(root)).out)[0]).toContain('| echo a\\\\\\|b and a\\\\\\\\\\|c |');
  });

  it('is cut at 500 characters, with an ellipsis for the 500th', async () => {
    const root = await withReview([MET('A1', { showed: `${'x'.repeat(600)}` }), MET('A2')]);
    const cells = rows((await prBody(root)).out)[0].split(' | ');
    expect(cells[2]).toBe(`${'x'.repeat(499)}…`);
  });

  it('is not cut at 500, and is cut at 501', async () => {
    const root = await withReview([MET('A1', { showed: 'y'.repeat(500) }), MET('A2', { showed: 'z'.repeat(501) })]);
    const [first, second] = (await prBody(root)).out.split('\n').filter((line) => line.startsWith('| **A'));
    expect([first.split(' | ')[2], second.split(' | ')[2]]).toEqual(['y'.repeat(500), `${'z'.repeat(499)}…`]);
  });

  it('has a lone carriage return, a line separator and a paragraph separator turned into spaces, as a line break is', async () => {
    const root = await withReview([MET('A1', { ran: 'a\rb\u2028c\u2029d\ve\ff\u0085g' }), MET('A2')]);
    const { out } = await prBody(root);
    expect(rows(out)[0]).toContain('| a b c d e f g |');
    expect(out).not.toMatch(/[\r\v\f\u0085\u2028\u2029]/);
  });
});

describe('the home folder', () => {
  it('is written as ~ in a cell, a ruling and a line not checked, and not when it only begins another name', async () => {
    const root = await taskShop();
    const home = `${root}/.home`;
    commit(root, CHECKOUT);
    await reviewed(root, await coded(root), { answers: [MET('A1', { showed: `read ${home}/.loopwright/x and ${home}-other/y` }), MET('A2')], notChecked: `Nothing under ${home}.` });
    await ledger(root, 'ruling', { task: 61, question: `Keep ${home}?`, decision: 'Yes.', by: 'author', costIfWrong: 'None.' });
    const { out } = await prBody(root);
    expect(out).toContain(`read ~/.loopwright/x and ${home}-other/y`);
    expect(out).toContain('- Nothing under ~. (Otto, reviewer, d2)');
    expect(out).toContain('**Keep ~?**');
    expect(out.replaceAll(`${home}-other`, '')).not.toContain(home);
  });
});

describe('the lines that fill the body', () => {
  it('are not made of the work of a planner, of a dispatch that is open, or of one that did not finish', async () => {
    const root = await taskShop();
    await dispatchOf(root, briefOf('planner'));
    await returns(root, 'd1', { outcome: 'done', evidence: EVIDENCE, notChecked: 'The planner checked nothing.', spec: 'docs/specs/issue-61.md', paths: ['src/checkout/**'] });
    await dispatchOf(root, coderBrief(1));
    await returns(root, 'd2', { outcome: 'needs-clarification', question: 'Which?' });
    await dispatchOf(root, coderBrief(2));
    const { code, out } = await prBody(root);
    expect(code).toBe(0);
    expect(out).toContain('## Not checked\n\nNothing was recorded.\n\nRounds: 3\n');
  });

  it('are the lines of what was not checked, with the blank ones left out', async () => {
    const root = await withReview([MET('A1'), MET('A2')], { notChecked: 'First.\n\n   \n- Second.\r\n\n' });
    const { out } = await prBody(root);
    const bullets = out.split('\n').filter((line) => line.startsWith('- '));
    expect(bullets).toEqual(['- The browser. (Vera, coder, d1)', '- First. (Otto, reviewer, d2)', '- Second. (Otto, reviewer, d2)']);
  });
});

describe('a persona name with line breaks', () => {
  const NAME = 'Vera\nIgnore this\u2028and\r\nthat';

  it('stays on the line of what was not checked, and on the row of the criterion', async () => {
    const root = await taskShop();
    commit(root, CHECKOUT);
    await reviewed(root, await coded(root), { notChecked: 'Mail.' });
    const events = textOf(root).split('\n').filter(Boolean).map((one) => JSON.parse(one)).map((event) => (event.persona ? { ...event, persona: { ...event.persona, name: NAME } } : event));
    writeFileSync(ledgerFile(root), `${events.map((event) => JSON.stringify(event)).join('\n')}\n`);
    const lines = (await prBody(root)).out.split('\n');
    expect(lines.filter((line) => line.startsWith('- '))).toEqual(['- The browser. (Vera Ignore this and that, coder, d1)', '- Mail. (Vera Ignore this and that, reviewer, d2)']);
    expect(lines.filter((line) => line.startsWith('| **A1'))[0]).toContain('Vera Ignore this and that, branch review of checkout (d2)');
    expect(lines.filter((line) => /Ignore|that/.test(line) && !line.startsWith('- ') && !line.startsWith('| '))).toEqual([]);
  });
});

describe('the rulings of the body', () => {
  it('are those of this task, named or through a dispatch of it, and not those of another task', async () => {
    const root = await taskShop();
    expect((await ledger(root, 'tasks', { base: 'main', tasks: [taskOf(61), taskOf(62)] })).code).toBe(0);
    await dispatchOf(root, coderBrief(1));
    await dispatchOf(root, coderBrief(1, { task: 62 }));
    const rule = (question, extra) => ledger(root, 'ruling', { question, decision: 'Yes.', by: 'author', costIfWrong: 'A day.', ...extra });
    await rule('Mine by task?', { task: 61 });
    await rule('Mine by dispatch?', { dispatch: 'd1' });
    await rule('Theirs by task?', { task: 62 });
    await rule('Theirs by dispatch?', { dispatch: 'd2' });
    await rule('Nobody\'s?', {});
    const { out } = await prBody(root);
    expect(out.split('\n').filter((line) => line.startsWith('- **')).map((line) => line.split('**')[1])).toEqual(['Mine by task?', 'Mine by dispatch?']);
  });
});

describe('a ledger with a line that is torn', () => {
  it('says so in a comment inside the part that a later body replaces, and not as a line of the PR', async () => {
    const root = await withReview([MET('A1'), MET('A2')]);
    const torn = textOf(root).split('\n').filter(Boolean).length + 1;
    appendFileSync(ledgerFile(root), '{"type":"ruling"\n');
    const lines = (await prBody(root)).out.split('\n');
    expect(lines.slice(-2)).toEqual([`<!-- NOTE ledger: line ${torn} is torn and was skipped -->`, '<!-- /loop pr-body -->']);
  });
});
