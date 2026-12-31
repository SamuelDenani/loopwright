import { describe, it, expect } from 'vitest';
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { callLoop, makeRepo } from './support.mjs';
import { ledger, ledgerFile, status, taskOf, textOf } from './ledger-support.mjs';

const RULING = { task: 1, question: 'Cents or euros?', decision: 'Cents.', by: 'author', costIfWrong: 'A migration.' };

/** A ledger with two good lines and a third that a crash cut in the middle of a write. */
async function torn() {
  const root = makeRepo();
  await ledger(root, 'tasks', { base: 'main', tasks: [taskOf(1)] });
  await ledger(root, 'ruling', RULING);
  appendFileSync(ledgerFile(root), '{"type":"ruling","at":"2026-01-02T03:04:05.000Z","task":1,"quest');
  return root;
}

describe('a torn line', () => {
  it('does not stop the next command, which says which line it is, and which starts on a line of its own', async () => {
    const root = await torn();
    const { code, out } = await ledger(root, 'ruling', { ...RULING, decision: 'Euros.' });
    expect(code).toBe(0);
    expect(out).toBe('recorded ruling\nNOTE ledger: line 3 is torn and was skipped');
    const lines = textOf(root).split('\n');
    expect(lines).toHaveLength(5);
    expect(lines[3]).toContain('"decision":"Euros."');
  });

  it('is said by a refusal too, so that it is not silent where nobody is looking', async () => {
    const root = await torn();
    const { code, out } = await ledger(root, 'ruling', { ...RULING, task: 9 });
    expect(code).toBe(1);
    expect(out.split('\n')).toEqual(['REFUSED ruling: task #9 is not registered', 'NOTE ledger: line 3 is torn and was skipped']);
  });

  it('is in status, as text and in --json, and the lines around it count', async () => {
    const root = await torn();
    expect((await callLoop(['status', '--rfc', '12'], { root })).out).toContain('Torn lines: 3');
    const json = await status(root);
    expect(json.torn).toEqual([{ line: 3, text: '{"type":"ruling","at":"2026-01-02T03:04:05.000Z","task":1,"quest' }]);
    expect(json.rulings).toHaveLength(1);
  });

  it('is not a line that happens to be JSON, and an empty line is not one', async () => {
    const root = makeRepo();
    await ledger(root, 'ruling', { ...RULING, task: undefined });
    writeFileSync(ledgerFile(root), `${readFileSync(ledgerFile(root), 'utf8')}\n12\n{"type":"nonsense"}\n`);
    expect((await status(root)).torn.map(({ line }) => line)).toEqual([3, 4]);
  });

});

describe('a line that is JSON and not an event', () => {
  it.each([
    ['tasks with no tasks', '{"type":"tasks","at":"t"}'],
    ['a task with no id', '{"type":"tasks","at":"t","base":"main","tasks":[{"title":"x","paths":[],"blockedBy":[],"criteria":[],"labels":[]}]}'],
    ['a return with no answer', '{"type":"return","at":"t","dispatch":"d1","head":"h"}'],
    ['a dispatch with no task', '{"type":"dispatch","at":"t","id":"d9","role":"coder","area":"a"}'],
    ['a dispatch with an id that is not one', '{"type":"dispatch","at":"t","id":"constructor","task":1,"role":"coder","area":"a"}'],
    ['a type that Object has', '{"type":"constructor","at":"t"}'],
    ['a ruling with no question', '{"type":"ruling","at":"t","decision":"d","by":"author","costIfWrong":"c"}'],
    ['a merge with no pr', '{"type":"merged","at":"t","task":1,"commit":"abc1234"}'],
    ['an event with no time', '{"type":"closed","task":1,"why":"w"}'],
  ])('is also a line that is JSON of a known type and lacks what the type needs: %s', async (_, line) => {
    const root = makeRepo();
    await ledger(root, 'tasks', { base: 'main', tasks: [taskOf(1)] });
    appendFileSync(ledgerFile(root), `${line}\n`);
    const json = await status(root);
    expect(json.torn).toEqual([{ line: 2, text: line }]);
    expect(json.tasks.map(({ id }) => id)).toEqual([1]);
  });
});
