/** The story of A2, step by step, with the calls of the skill: what the leader sees at each point is kept in `seen`. */
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { RFC } from './ledger-support.mjs';
import { git } from './support.mjs';
import { PATHS, coderOf, dispatchIn, flowShop, handIn, loop, runCommand, runPrinted, skillCall, workerCall, worktree } from './worker-flow-support.mjs';

const WAIT_NOW = ['--timeout', '0'];
const rfc = String(RFC);
export const sessions = (shop) => shop.fake.calls().filter(({ args }) => args[1] === 'claude');

/** What `next` says, the two worktrees, and a worker in each. */
export async function startWave(shop, seen) {
  seen.next = (await loop(shop, shop.root, ['next', '--rfc', rfc])).out;
  worktree(shop, 61, 'card');
  worktree(shop, 62, 'catalog');
  seen.a1 = await dispatchIn(shop, 61, coderOf(61, PATHS[61]));
  seen.b1 = await dispatchIn(shop, 62, coderOf(62, PATHS[62]));
  seen.openA = await loop(shop, shop.trees[61], workerCall('open', seen.a1));
  seen.openB = await loop(shop, shop.trees[62], workerCall('open', seen.b1));
  seen.a2 = await dispatchIn(shop, 61, coderOf(61, PATHS[61], 2));
  seen.second = await loop(shop, shop.trees[61], workerCall('open', seen.a2));
  seen.startedBefore = sessions(shop).length;
  seen.waiting = await loop(shop, shop.root, [...workerCall('wait', seen.a1), ...WAIT_NOW]);
}

/** Both workers hand in, the leader waits, records each answer in its worktree and closes it. */
export async function answerWave(shop, seen) {
  seen.returned = [await handIn(shop, 61, seen.a1), await handIn(shop, 62, seen.b1)];
  seen.answered = await loop(shop, shop.root, [...workerCall('wait', seen.a1), ...WAIT_NOW]);
  const file = (task, id) => join(shop.trees[task], '.loopwright/run', id, 'answer.md');
  const record = (task, id) => loop(shop, shop.trees[task], skillCall('ledger', 'return', { '<RFC>': rfc, '<id>': id, '<message file>': file(task, id) }));
  // d1 is recorded by the command at the end of its line of `wait`, run whole as printed; d2 by the call of the skill.
  seen.copied = runPrinted(shop, seen.answered.out.split('\n')[0]);
  seen.recorded = [seen.copied, await record(62, seen.b1)];
  // d1 is closed by the last line of the note of `ledger return`, run whole as printed; d2 by the call of the skill.
  const noted = seen.copied.out.split('\n').at(-1);
  seen.closed = [runCommand(shop, noted.slice(noted.indexOf(': cd ') + 2)), await loop(shop, shop.trees[62], workerCall('close', seen.b1))];
  seen.settings = [61, 62].map((task) => existsSync(join(shop.trees[task], '.claude/settings.local.json')));
  seen.afterClose = await loop(shop, shop.trees[61], workerCall('open', seen.a2));
}

/** c waits for a; the merge of a is recorded; then c starts, in a third worktree. */
export async function afterMerge(shop, seen) {
  seen.nextBefore = (await loop(shop, shop.root, ['next', '--rfc', rfc])).out;
  const commit = git(shop.root, 'rev-parse', 'HEAD').trim();
  seen.merged = await loop(shop, shop.root, ['ledger', 'merged', '--rfc', rfc, '--input', '-'], JSON.stringify({ task: 61, pr: 71, commit, files: PATHS[61] }));
  seen.nextAfter = (await loop(shop, shop.root, ['next', '--rfc', rfc])).out;
  worktree(shop, 63, 'total');
  seen.c1 = await dispatchIn(shop, 63, coderOf(63, PATHS[63]));
  seen.openC = await loop(shop, shop.trees[63], workerCall('open', seen.c1));
}

export async function follow() {
  const shop = await flowShop();
  const seen = {};
  await startWave(shop, seen);
  await answerWave(shop, seen);
  await afterMerge(shop, seen);
  return { shop, seen };
}
