import { describe, it, expect } from 'vitest';
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { callLoop, makeRepo } from './support.mjs';
import { onboarded } from './brief-support.mjs';
import { PERSON, coderBrief, ledgerFile, taskOf } from './ledger-support.mjs';

const CALL = resolve(import.meta.dirname, 'fixtures/call.mjs');

/** One process for each call, all started before any of them ends. They share the home, which is the root of the repo. */
function together(root, calls) {
  return Promise.all(calls.map(({ args, input }) => new Promise((done) => {
    const child = spawn(process.execPath, [CALL, root, 'ledger', ...args, '--rfc', '12', '--input', '-'], { stdio: ['pipe', 'pipe', 'inherit'] });
    let out = '';
    child.stdout.on('data', (chunk) => { out += chunk; });
    child.on('exit', (code) => done({ code, out: out.trimEnd() }));
    child.stdin.end(JSON.stringify(input));
  })));
}
/** The setup goes through the same home as the processes: the root of the repo. */
async function started(root) {
  const call = (event, body) => callLoop(['ledger', event, '--rfc', '12', '--input', '-'], { root, home: root, stdin: JSON.stringify(body) });
  await call('tasks', { base: 'main', tasks: [taskOf(1), taskOf(61)] });
  for (const task of [1, 61]) await call('approval', { task, ...PERSON });
  return root;
}
const linesOf = (root) => readFileSync(ledgerFile(root, root), 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line));

describe('ten processes that write at the same time (A5)', () => {
  it('leave ten whole lines, one for each', { timeout: 60_000 }, async () => {
    const root = await started(makeRepo());
    const ruling = (n) => ({ args: ['ruling'], input: { task: 1, question: `Question ${n}?`, decision: 'Yes.', by: 'author', costIfWrong: 'None.' } });
    const results = await together(root, Array.from({ length: 10 }, (_, n) => ruling(n)));
    expect(results.map(({ code }) => code)).toEqual(Array(10).fill(0));
    const events = linesOf(root);
    expect(events).toHaveLength(13);
    expect(new Set(events.slice(3).map(({ question }) => question)).size).toBe(10);
  });

  it('refuse what the order makes wrong, and only that: ten that close one task close it once', { timeout: 60_000 }, async () => {
    const root = await started(makeRepo());
    const results = await together(root, Array.from({ length: 10 }, () => ({ args: ['closed'], input: { task: 1, why: 'Dropped.' } })));
    expect(results.filter(({ code }) => code === 0)).toHaveLength(1);
    expect(results.filter(({ code }) => code === 1).every(({ out }) => out === 'REFUSED closed: task #1 is closed already')).toBe(true);
    expect(linesOf(root).filter(({ type }) => type === 'closed')).toHaveLength(1);
  });

  it('give ten dispatches ten ids, none twice', { timeout: 90_000 }, async () => {
    const root = await started(await onboarded());
    const results = await together(root, Array.from({ length: 10 }, (_, n) => ({ args: ['dispatch'], input: coderBrief(n + 1, { step: { n: n + 1, of: 10, text: 'Do it.' } }) })));
    expect(results.map(({ code }) => code)).toEqual(Array(10).fill(0));
    const ids = linesOf(root).filter(({ type }) => type === 'dispatch').map(({ id }) => id);
    expect([...ids].sort()).toEqual(Array.from({ length: 10 }, (_, n) => `d${n + 1}`).sort());
  });
});
