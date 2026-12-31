/** Shared by the tests of the answer of a worker: the worker hands it in, the leader looks, waits, records and closes. */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { RFC, reply } from './ledger-support.mjs';
import { runLoop } from '../../loop/cli.mjs';
import { exec } from '../../tracker/lib/context.mjs';
import { callLoop } from './support.mjs';
import { open, runOf, workerShop } from './worker-open-support.mjs';

export const SESSION = 'fake-1';
export const DONE = { outcome: 'done', evidence: [{ command: 'go test ./...', showed: 'ok' }], notChecked: 'The browser.', commits: ['abc1234'] };
export const OUTCOMES = {
  done: DONE,
  'needs-clarification': { outcome: 'needs-clarification', question: 'Which cache?' },
  'outside-scope': { outcome: 'outside-scope', what: 'The cache.' },
  blocked: { outcome: 'blocked', waitsFor: 'The migration.' },
};

/** A shop with `d1` opened as a session. */
export async function openedShop(options) {
  const shop = await workerShop(options);
  expectOpened(await open(shop));
  return shop;
}
const expectOpened = ({ code }) => {
  if (code !== 0) throw new Error('the worker did not open');
};

/** `loop worker <verb> ...` as the worker runs it, in its worktree; `leader` runs it from the main checkout. */
export const asWorker = (shop, argv, stdin = '') => callLoop(['worker', ...argv], { root: shop.wt, home: shop.home, env: shop.env, stdin });
export const asLeader = (shop, argv, extra = {}) => callLoop(['worker', ...argv], { root: shop.root, home: shop.home, env: shop.env, ...extra });

/** `loop worker return d1 --input -` with the message of `answer`. */
export const giveBack = (shop, answer, id = 'd1') => asWorker(shop, ['return', id, '--input', '-'], typeof answer === 'string' ? answer : reply(answer));
export const answerOf = (shop, id = 'd1') => join(runOf(shop, id), 'answer.md');
export const kept = (shop, id = 'd1') => (existsSync(answerOf(shop, id)) ? readFileSync(answerOf(shop, id), 'utf8') : null);

/** `loop ledger return` of the file that the worker kept, as the leader runs it. */
export const recordReturn = (shop, id = 'd1') => callLoop(['ledger', 'return', '--rfc', String(RFC), '--dispatch', id, '--input', answerOf(shop, id)], { root: shop.wt, home: shop.home, env: shop.env });

/** The same, with more of the ctx than `callLoop` gives: `clock` and `sleep` for `wait`. */
export const leaderWith = (shop, argv, more) => runLoop(['worker', ...argv], { root: shop.root, home: shop.home, env: shop.env, exec, now: new Date(AT), stdin: () => '', ...more });

export const AT = Date.parse('2026-01-02T03:04:05Z');
/** `minutes` after the clock of the other tests, as a Date. */
export const later = (minutes) => new Date(AT + minutes * 60_000);
/** What the fake lists for the session of d1, instead of a working one. */
export const listing = (shop, row) => shop.fake.set({ states: { [SESSION]: row } });
