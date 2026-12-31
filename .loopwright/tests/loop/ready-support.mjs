/** Shared by the tests of `loop ready` and `loop pr-body`: a task on its own branch, work committed on it, and the dispatches that went with it. */
import { appendFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from 'vitest';
import { onboarded } from './brief-support.mjs';
import { callLoop, git, writeFiles } from './support.mjs';
import { A1, A2, CODER_DONE, RFC, approve, coderBrief, dispatchOf, eventsOf, ledger, returns, reviewBrief, reviewDone, taskOf } from './ledger-support.mjs';

export const MET = (id, extra = {}) => ({ id, met: true, ran: `npm test -- ${id}`, showed: `${id} ok`, ...extra });
const nextId = (root) => `d${eventsOf(root).filter(({ type }) => type === 'dispatch').length + 1}`;

/** Task 61 (A1, A2, `src/checkout/**`) is registered, and the shop is on a branch of its own, clean, off main. */
export async function taskShop(task = taskOf(61)) {
  const root = await onboarded();
  appendFileSync(join(root, '.git/info/exclude'), '.home/\n');
  git(root, 'add', '-A');
  git(root, 'commit', '-q', '-m', 'onboarded');
  git(root, 'checkout', '-q', '-b', 'task/61');
  expect((await ledger(root, 'tasks', { base: 'main', tasks: [task] })).code).toBe(0);
  expect((await approve(root, task.id)).code).toBe(0);
  return root;
}

export function commit(root, files, message = 'work') {
  writeFiles(root, files);
  git(root, 'add', '-A');
  git(root, 'commit', '-q', '-m', message);
}

/** A coder dispatched on HEAD and back done: its id. */
export async function coded(root, extra = {}) {
  const id = nextId(root);
  expect((await dispatchOf(root, coderBrief(1, extra))).code).toBe(0);
  expect((await returns(root, id, { ...CODER_DONE, notChecked: 'The browser.' })).code).toBe(0);
  return id;
}

/** A branch review of `over` that answered `criteria` (or all those of its brief) and came back with `verdict`: its id. */
export async function reviewed(root, over, { verdict = 'approved', criteria = [A1, A2], answers = criteria.map(({ id }) => MET(id)), reason, notChecked, ...brief } = {}) {
  const id = nextId(root);
  expect((await dispatchOf(root, reviewBrief([over], { criteria, ...brief }), ...(reason === undefined ? [] : ['--reason', reason]))).code).toBe(0);
  const done = await returns(root, id, reviewDone(verdict, { criteria: answers, ...(notChecked === undefined ? {} : { notChecked }) }));
  expect(done.out).toBe(`recorded return of ${id}: done`);
  return id;
}

export const CATALOG = { area: 'catalog', paths: ['src/catalog/price.ts'] };
export const ready = (root, ...args) => callLoop(['ready', '--rfc', String(RFC), '--task', '61', ...args], { root });
export const prBody = (root, ...args) => callLoop(['pr-body', '--rfc', String(RFC), '--task', '61', ...args], { root });

export const CHECKOUT = { 'src/checkout/place.ts': 'export type Cents = number;\nexport const fee = 1;\n' };

/** Work on checkout, committed, coded and reviewed with every criterion met. */
export async function finished() {
  const root = await taskShop();
  commit(root, CHECKOUT);
  const coder = await coded(root);
  await reviewed(root, coder);
  return { root, coder };
}
