/** Shared by the ledger tests: an onboarded shop, tasks registered in it, and the calls that go through stdin the way the skills' do. */
import { readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { expect } from 'vitest';
import { briefOf, onboarded } from './brief-support.mjs';
import { callLoop } from './support.mjs';

export const RFC = 12;
export const A1 = { id: 'A1', action: 'Pay with a gift card', effect: 'The total drops by its value', check: 'A test pays with one' };
export const A2 = { id: 'A2', action: 'Pay with an empty card', effect: 'The order is refused', check: 'A test pays with one' };
export const taskOf = (id, extra = {}) => ({ id, title: `Task ${id}`, paths: ['src/checkout/**'], blockedBy: [], criteria: [A1, A2], labels: [], ...extra });

/** The ledger of a repo that has no remote: `local/<its folder>`, under the home that `callLoop` gives by default. */
export const ledgerFile = (root, home = join(root, '.home')) => join(home, '.loopwright/ledgers/local', basename(root).toLowerCase(), `rfc-${RFC}.jsonl`);
export const textOf = (root) => readFileSync(ledgerFile(root), 'utf8');
export const eventsOf = (root) => textOf(root).split('\n').filter(Boolean).map((line) => JSON.parse(line));

export const ledger = (root, event, input, ...args) => callLoop(['ledger', event, '--rfc', String(RFC), ...args, '--input', '-'], { root, stdin: typeof input === 'string' ? input : JSON.stringify(input) });
export const status = async (root, ...args) => JSON.parse((await callLoop(['status', '--rfc', String(RFC), '--json', ...args], { root })).out);

/** The onboarded shop is built once for a file, and the first test must not pay for it: `beforeAll(warm, SLOW)`. */
export const warm = () => onboarded().then(() => undefined);
export const SLOW = 60_000;

/** What a person's approval says, as `/grill-rfc` records it. */
export const PERSON = { by: 'person', who: 'octocat', where: 'answered in the /grill-rfc session, 2026-12-31' };
export const approve = (root, task = 61, extra = {}) => ledger(root, 'approval', { task, ...PERSON, ...extra });

/** An onboarded shop with `tasks` registered, and approved by a person: nothing is dispatched without that. */
export async function registered(tasks = [taskOf(61)]) {
  const root = await onboarded();
  expect((await ledger(root, 'tasks', { base: 'main', tasks })).code).toBe(0);
  for (const { id } of tasks) expect((await approve(root, id)).code).toBe(0);
  return root;
}

export const reply = (answer) => `All done.\n\`\`\`json\n${JSON.stringify(answer)}\n\`\`\``;
export const EVIDENCE = [{ command: 'go test ./...', showed: 'ok' }];
export const CODER_DONE = { outcome: 'done', evidence: EVIDENCE, notChecked: 'The browser.', commits: ['abc1234'] };
export const reviewDone = (verdict = 'approved', extra = {}) => ({
  outcome: 'done', evidence: EVIDENCE, notChecked: 'The browser.', verdict, findings: verdict === 'approved' ? [] : ['Total can go negative.'],
  criteria: [{ id: 'A1', met: verdict === 'approved', ran: 'go test ./... -run Card', showed: verdict === 'approved' ? 'ok' : 'FAIL' }], ...extra,
});

export const coderBrief = (n = 1, extra = {}) => briefOf('coder', { step: { n, of: 3, text: `Do step ${n}.` }, ...extra });
export const reviewBrief = (reviews, extra = {}) => briefOf('reviewer', { reviews, scope: 'branch', ...extra });
export const dispatchOf = (root, brief, ...args) => ledger(root, 'dispatch', brief, ...args);
export const returns = (root, id, answer) => ledger(root, 'return', typeof answer === 'string' ? answer : reply(answer), '--dispatch', id);

/** A coder that came back done, and the review of it that came back with `verdict`: `[d1, d2]`. */
export async function reviewed(root, verdict = 'approved') {
  expect((await dispatchOf(root, coderBrief())).code).toBe(0);
  expect((await returns(root, 'd1', CODER_DONE)).code).toBe(0);
  expect((await dispatchOf(root, reviewBrief(['d1']))).code).toBe(0);
  expect((await returns(root, 'd2', reviewDone(verdict))).code).toBe(0);
}
