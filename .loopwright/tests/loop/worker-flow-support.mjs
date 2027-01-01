/** Shared by the flow tests of worker mode: an RFC of three tasks on the shop, the worktrees of its free tasks, a fake agentop, and the calls as the skills write them. */
import { cpSync, mkdirSync, realpathSync, symlinkSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { fakeAgentop } from '../support/fake-agentop.mjs';
import { callsIn, read } from '../skills-support.mjs';
import { onboarded } from './brief-support.mjs';
import { RFC, approve, ledger, reply, taskOf } from './ledger-support.mjs';
import { briefOf } from './brief-support.mjs';
import { callLoop, git, writeFiles } from './support.mjs';

const LAYER = resolve(import.meta.dirname, '../..');
const AGENT = '---\nname: agent\n---\nA specialist.\n';
export const SKILL = '.claude/skills/execute-issue/SKILL.md';

/** The brief of a coder of `task`, in the paths that its area owns. */
export const coderOf = (task, paths, n = 1) => briefOf('coder', { task, paths, step: { n, of: 3, text: `Do step ${n}.` } });
const TASKS = [
  taskOf(61, { title: 'Pay with a card', paths: ['src/checkout/**'] }),
  taskOf(62, { title: 'List the catalog', paths: ['src/catalog/**'] }),
  taskOf(63, { title: 'Show the total', paths: ['src/checkout/**'], blockedBy: [61] }),
];
export const PATHS = { 61: ['src/checkout/place.ts'], 62: ['src/catalog/list.ts'], 63: ['src/checkout/totals.ts'] };

/** An onboarded repo with the three tasks registered and approved, the user file turned on, and a fake agentop that Agentistics "opened". */
export async function flowShop({ settings = true } = {}) {
  const root = await onboarded({ '.gitignore': '.home/\n.loopwright/node_modules/\n.loopwright/loop/\n.loopwright/tracker/\n.loopwright/scripts/\n', '.claude/agents/coder.md': AGENT, '.claude/agents/reviewer.md': AGENT });
  if (settings) writeFiles(root, { '.home/.loopwright/config.yml': 'workers:\n  provider: agentistics\n' });
  await ledger(root, 'tasks', { base: 'main', tasks: TASKS });
  for (const { id } of TASKS) await approve(root, id);
  git(root, 'add', '-A');
  git(root, 'commit', '-q', '-m', 'shop');
  const fake = fakeAgentop({}, { AGENTOP_MANAGED_ID: 'session-1' });
  return { root, home: join(root, '.home'), fake, env: fake.env, trees: {} };
}

/** A linked worktree on `task/<id>-<slug>`, with the packages in place, as section 3 of the skill makes it. */
export function worktree(shop, id, slug) {
  const wt = realpathSync(shop.root).concat(`-${id}`);
  git(shop.root, 'worktree', 'add', '-q', wt, '-b', `task/${id}-${slug}`);
  // The CLI and its packages, so that a line printed for the leader can be run as a process, as it is printed.
  mkdirSync(join(wt, '.loopwright'), { recursive: true });
  for (const folder of ['loop', 'tracker', 'scripts']) cpSync(join(LAYER, folder), join(wt, '.loopwright', folder), { recursive: true });
  symlinkSync(join(LAYER, 'node_modules'), join(wt, '.loopwright/node_modules'));
  shop.trees[id] = wt;
  return wt;
}

/** `loop <argv>` in `root`, with the home, the environment and the fake of the shop. */
export const loop = (shop, root, argv, stdin = '') => callLoop(argv, { root, home: shop.home, env: shop.env, stdin });

/** The words of the first call in the skill of `command` (and `sub`), with its placeholders filled. */
export function skillCall(command, sub, fill) {
  const call = callsIn(read(SKILL)).find((one) => one.command === command && (sub === undefined || one.words[1] === sub || one.words[0] === sub));
  return Object.entries(fill).reduce((text, [key, value]) => text.replaceAll(key, value), call.words.join(' ')).split(' ');
}

const WORKER = { open: 'open', wait: 'wait', ask: 'ask', end: 'end', close: 'close' };
/** `loop worker <verb>` as the skill writes it, for dispatch `id`. */
export const workerCall = (verb, id) => skillCall('worker', WORKER[verb], { '<id>': id, '<RFC>': String(RFC) });

/** `ledger dispatch` of `brief` in the worktree of its task, as section 4 says: the id that it prints. */
export async function dispatchIn(shop, task, brief) {
  const { code, out } = await loop(shop, shop.trees[task], ['ledger', 'dispatch', '--rfc', String(RFC), '--input', '-'], JSON.stringify(brief));
  if (code !== 0) throw new Error(`dispatch refused: ${out}`);
  return /^id: (d\d+)$/m.exec(out)[1];
}

export const DONE = { outcome: 'done', evidence: [{ command: 'go test ./...', showed: 'ok' }], notChecked: 'The browser.', commits: ['abc1234'] };
/** What a worker does at the end of its turn, in its worktree: `worker return <id> --input -`. */
export const handIn = (shop, task, id) => loop(shop, shop.trees[task], ['worker', 'return', id, '--input', '-'], reply(DONE));

/** What the leader copies: the command at the end of the line of `wait` (after its words), run whole by a shell, as printed. */
export const runPrinted = (shop, line) => runCommand(shop, line.slice(line.indexOf(': cd ') + 2));

/** A command line that the CLI printed for the leader, run whole by a shell, as printed. */
export function runCommand(shop, command) {
  const result = spawnSync('/bin/sh', ['-c', command], { env: { ...shop.env, HOME: shop.home }, encoding: 'utf8' });
  return { code: result.status, out: (result.stdout + result.stderr).trimEnd(), command };
}

/** The note that `ledger return` adds for a dispatch that still has a session: the line to run is its last. */
export const closeNote = (shop, task, id) => `NOTE return: ${id} still has a session: close it, which takes its settings file out and asks it to retire: cd ${shop.trees[task]} && node .loopwright/loop/cli.mjs worker close ${id} --rfc ${RFC}`;
