/** Shared by the tests of `loop worker open`: a shop with a task and its dispatch, a linked worktree on the task's branch, and a fake agentop. */
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fakeAgentop } from '../support/fake-agentop.mjs';
import { onboarded } from './brief-support.mjs';
import { CODER_DONE, RFC, approve, coderBrief, dispatchOf, eventsOf, ledger, returns, reviewBrief, taskOf } from './ledger-support.mjs';
import { callLoop, git } from './support.mjs';

const WORKER = resolve(import.meta.dirname, 'fixtures/worker.mjs');
const AGENT = '---\nname: agent\n---\nA specialist.\n';

/** A shop, a linked worktree on `task/61-gift` with the packages in place, and `d1`, a coder, open. `reviewers`: d1 came back, and `d2` (and `d3`, with 2) review it. */
export async function workerShop({ reviewers = 0, steps = 1 } = {}) {
  const root = await onboarded({ '.gitignore': '.home/\n.loopwright/node_modules/\n', '.claude/agents/coder.md': AGENT, '.claude/agents/reviewer.md': AGENT });
  await ledger(root, 'tasks', { base: 'main', tasks: [taskOf(61)] });
  await approve(root, 61);
  for (let n = 1; n <= steps; n += 1) await dispatchOf(root, coderBrief(n));
  if (reviewers > 0) {
    await returns(root, 'd1', CODER_DONE);
    await dispatchOf(root, reviewBrief(['d1']));
  }
  if (reviewers > 1) await dispatchOf(root, reviewBrief(['d1'], { scope: 'step' }));
  git(root, 'add', '-A');
  git(root, 'commit', '-q', '-m', 'shop');
  const wt = realpathSync(root).concat('-wt');
  git(root, 'worktree', 'add', '-q', wt, '-b', 'task/61-gift');
  mkdirSync(join(wt, '.loopwright/node_modules'), { recursive: true });
  const fake = fakeAgentop({}, { AGENTOP_MANAGED_ID: 'session-1' });
  const home = join(root, '.home');
  const ledgerEvents = () => eventsOf(root);
  return { root, wt, home, fake, ledgerEvents, env: fake.env };
}

/** An opening with no row, as a call leaves it when agentop answers with nothing that can be read; agentop is fine again after. */
export async function openingWithNoRow(shop) {
  shop.fake.set({ claude: 'stderr-only' });
  const first = await open(shop);
  shop.fake.set({ claude: 'ok' });
  return first;
}

/** A row in the fake's list, as a session that an earlier call started would be. */
export function addRow(shop, row) {
  const file = join(dirname(shop.env.PATH), 'state.json');
  const state = JSON.parse(readFileSync(file, 'utf8'));
  state.rows.push({ harness: 'claude', status: 'running', ...row });
  writeFileSync(file, JSON.stringify(state));
}

/** A second linked worktree, on another branch of the same task, with the packages in place. */
export function secondWorktree(shop) {
  const wt = `${shop.wt}2`;
  git(shop.root, 'worktree', 'add', '-q', wt, '-b', 'task/61-other');
  mkdirSync(join(wt, '.loopwright/node_modules'), { recursive: true });
  return wt;
}

export const OPEN = (id, ...extra) => ['worker', 'open', id, '--rfc', String(RFC), ...extra];
const AGENTISTICS = ['--workers', 'agentistics'];
const LATER = (minutes) => new Date(Date.parse('2026-01-02T03:04:05Z') + minutes * 60_000);

/** `loop worker open <id>` in the worktree, in this process, `minutes` after the clock of the other tests. */
export const open = (shop, id = 'd1', { args = AGENTISTICS, minutes = 0, root = shop.wt, env = shop.env } = {}) => callLoop(OPEN(id, ...args), { root, home: shop.home, env, now: LATER(minutes) });

/** The same, in a process of its own that can be killed: `{ child, done }`, `done` giving `{ code, out }`. */
export function openProcess(shop, id = 'd1') {
  const child = spawn(process.execPath, [WORKER, shop.wt, shop.home, ...OPEN(id, ...AGENTISTICS)], { stdio: ['pipe', 'pipe', 'inherit'], env: shop.env });
  let out = '';
  child.stdout.on('data', (chunk) => { out += chunk; });
  const done = new Promise((finish) => child.on('exit', (code, signal) => finish({ code, signal, out: out.trimEnd() })));
  child.stdin.end();
  return { child, done };
}

/** What a call of `agentop session claude` was given, one array each. */
export const starts = (shop) => shop.fake.calls().filter(({ args }) => args[1] === 'claude').map(({ args }) => args);
export const workerEvents = (shop) => shop.ledgerEvents().filter(({ type }) => type === 'worker');
export const settingsOf = (shop) => join(shop.wt, '.claude/settings.local.json');
export const runOf = (shop, id = 'd1') => join(shop.wt, '.loopwright/run', id);
export const readSettings = (shop) => JSON.parse(readFileSync(settingsOf(shop), 'utf8'));

/** True when this call left nothing in the worktree: no settings file, no run folder. */
export const clean = (shop) => !existsSync(settingsOf(shop)) && !existsSync(join(shop.wt, '.loopwright/run'));
export const forget = (shop, path) => rmSync(join(shop.wt, path), { recursive: true, force: true });
