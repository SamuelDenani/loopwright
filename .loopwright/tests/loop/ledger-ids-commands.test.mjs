import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { briefOf, onboarded } from './brief-support.mjs';
import { callLoop } from './support.mjs';
import { PERSON } from './ledger-support.mjs';
import { T, repoWith, shop, taskOf, tasksEvent, out } from './next-support.mjs';

const RFC = 't-3750c3f14f';
const [P, Q] = ['s-3750c3f14f', 's-9a8b7c6d5e'];
const PAY = taskOf(P, { title: 'Card balance', paths: ['src/payments/**'] });
const SHOP = taskOf(Q, { title: 'Pay with a card', paths: ['src/checkout/**'], blockedBy: [P] });
const loop = (root, ...argv) => callLoop(argv, { root, home: root });
const written = (root, rfc) => readFileSync(join(root, '.loopwright/ledgers/local', basename(root).toLowerCase(), `rfc-${rfc}.jsonl`), 'utf8');
const merged = (task, at) => ({ type: 'merged', at: T(at), task, pr: 70, commit: 'abc1234' });
const record = (root, event, body, rfc = RFC) => callLoop(['ledger', event, '--rfc', String(rfc), '--input', '-'], { root, home: root, stdin: JSON.stringify(body) });

describe('loop ledger, for a card of the board', () => {
  it('records tasks that have s- ids, in a file named for the card, and says them as they are', async () => {
    const root = repoWith();
    const { code, out: text } = await record(root, 'tasks', { base: 'main', tasks: [PAY, SHOP] });
    expect([code, text]).toEqual([0, `recorded tasks: ${P}, ${Q}`]);
    expect(JSON.parse(written(root, RFC).trim()).tasks.map(({ id }) => id)).toEqual([P, Q]);
  });

  it('keeps a task that was sent as the text of a number as the number, and says it as #61', async () => {
    const root = repoWith();
    const { out: text } = await record(root, 'tasks', { base: 'main', tasks: [taskOf('61')] }, '61');
    expect(text).toBe('recorded tasks: #61');
    expect(JSON.parse(written(root, 61).trim()).tasks[0].id).toBe(61);
  });

  it('refuses an id that is neither, and says what is allowed', async () => {
    const { code, out: text } = await record(repoWith(), 'tasks', { base: 'main', tasks: [taskOf('t-3750c3f14f')] });
    expect(code).toBe(1);
    expect(text).toContain('input.tasks[0].id must be a whole number above zero, or s- and hex digits');
  });

  it.each(['t-', 's-3750c3f14f', '0', '#12'])('refuses %s for --rfc with the usage', async (rfc) => {
    const { code, out: text } = await record(repoWith(), 'tasks', { base: 'main', tasks: [PAY] }, rfc);
    expect([code, text.startsWith('loop ledger <')]).toEqual([2, true]);
  });

  it('refuses a blocker that is nowhere, and a circle, by the ids as they are', async () => {
    const root = repoWith();
    const lost = await record(root, 'tasks', { base: 'main', tasks: [taskOf(Q, { blockedBy: ['s-ffff'] })] });
    expect(lost.out).toBe(`REFUSED tasks: ${Q} is blocked by s-ffff, which is not in the set or in the ledger`);
    const circle = await record(root, 'tasks', { base: 'main', tasks: [taskOf(P, { blockedBy: [Q] }), taskOf(Q, { blockedBy: [P] })] });
    expect(circle.out).toBe(`REFUSED tasks: tasks block each other in a circle: ${P}, ${Q}, ${P}`);
  });

  it('refuses a ruling and an end for a task that is not registered, by its id', async () => {
    const root = repoWith();
    await record(root, 'tasks', { base: 'main', tasks: [PAY] });
    expect((await record(root, 'closed', { task: Q, why: 'not needed' })).out).toBe(`REFUSED closed: task ${Q} is not registered`);
    expect((await record(root, 'closed', { task: P, why: 'not needed' })).code).toBe(0);
    expect((await record(root, 'closed', { task: P, why: 'again' })).out).toBe(`REFUSED closed: task ${P} is closed already`);
  });
});

describe('loop status, next and paths, for a card of the board', () => {
  const events = [tasksEvent([PAY, SHOP]), out(P, 'd1')];

  it('says the tasks by their ids, with what a task waits for', async () => {
    const root = shop({ [RFC]: events });
    const text = (await loop(root, 'status', '--rfc', RFC)).out;
    expect(text).toContain(`RFC ${RFC} · 2 tasks · base main`);
    expect(text).toContain(`${P} Card balance: running`);
    expect(text).toContain(`${Q} Pay with a card: waiting on ${P}`);
  });

  it('lists the ledgers of both kinds, the numbers first', async () => {
    const root = shop({ [RFC]: events, 12: [tasksEvent([taskOf(61)])], 7: [tasksEvent([taskOf(5)])] });
    const lines = (await loop(root, 'status')).out.split('\n').map((line) => line.slice(0, line.indexOf(':')));
    expect(lines).toEqual(['RFC 7', 'RFC 12', `RFC ${RFC}`]);
  });

  it('says what may start by id, and what waits for which', async () => {
    const root = shop({ [RFC]: [tasksEvent([PAY, SHOP])] });
    const text = (await loop(root, 'next', '--rfc', RFC)).out;
    expect(text).toContain(`Start now:\n  ${P} Card balance`);
    expect(text).toContain(`  ${Q} Pay with a card: src/checkout/**\n    waits for ${P}`);
  });

  it('says a task of another RFC by its card and its id, whichever kind either one is', async () => {
    const root = shop({ [RFC]: [tasksEvent([taskOf(Q, { paths: ['src/payments/**'] })])], 12: [tasksEvent([taskOf(61, { paths: ['src/payments/**'] })]), out(61, 'd1')] });
    const text = (await loop(root, 'next', '--rfc', RFC)).out;
    expect(text).toContain(`its src/payments/** meets src/payments/** of RFC 12 #61`);
  });

  it('checks the paths of a piece against what runs, by ids', async () => {
    const root = shop({ [RFC]: [tasksEvent([PAY, taskOf(Q, { paths: ['src/payments/**'] })]), out(P, 'd1')] });
    const { code, out: text } = await loop(root, 'paths', '--rfc', RFC, '--task', Q);
    expect(code).toBe(1);
    expect(text).toContain(`REFUSED paths: ${Q} waits for ${P}, which runs`);
  });

  it('counts a merged piece, and finishes the RFC when every piece is ended', async () => {
    const root = shop({ [RFC]: [tasksEvent([PAY]), merged(P, 3)] });
    expect((await loop(root, 'next', '--rfc', RFC)).out).toBe(`RFC ${RFC} is finished: every task is merged or closed.`);
  });
});

describe('loop ledger dispatch, for a piece of the board', () => {
  const call = (root, event, body, ...args) => callLoop(['ledger', event, '--rfc', RFC, ...args, '--input', '-'], { root, stdin: JSON.stringify(body) });

  it('writes the prompt with the id as it is, keeps it in the ledger, and refuses what the ledger refuses by that id', async () => {
    const root = await onboarded();
    expect((await call(root, 'tasks', { base: 'main', tasks: [taskOf(P)] })).code).toBe(0);
    expect((await call(root, 'approval', { task: P, ...PERSON })).code).toBe(0);
    const sent = await call(root, 'dispatch', briefOf('coder', { task: P }), '--json');
    const { id, prompt } = JSON.parse(sent.out);
    expect([id, readFileSync(prompt, 'utf8')]).toEqual(['d1', expect.stringContaining(`Task ${P}: Accept a gift card as payment`)]);
    const again = await call(root, 'dispatch', briefOf('coder', { task: Q }));
    expect(again.out).toContain(`task ${Q} is not registered`);
  });
});
