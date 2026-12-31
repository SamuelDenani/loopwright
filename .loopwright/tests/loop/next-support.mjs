/** Shared by the tests of `loop next` and `loop paths`: ledgers written by hand, as the commands leave them, in a repo that holds a config and a map. */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { callLoop, makeRepo } from './support.mjs';
import { DONE, T, back, coder, dispatch, persona } from './ledger-written.mjs';
import { ledgerFile, taskOf } from './ledger-support.mjs';

export { DONE, T, back, coder, taskOf };

export const tasksEvent = (tasks, at = 1) => ({ type: 'tasks', at: T(at), base: 'main', tasks });
export const merged = (task, at, commit = 'abc1234') => ({ type: 'merged', at: T(at), task, pr: 70 + task, commit });
export const closed = (task, at) => ({ type: 'closed', at: T(at), task, why: 'not needed' });
export const force = (task, over, said, at = 2) => ({ type: 'force', at: T(at), task, over, said });

/** A task that was dispatched and has not ended: its coder is out. */
export const out = (task, id, at = 2) => ({ ...coder(id, at, 1), task });
/** A task whose planner came back done with `paths`. */
export const planned = (task, id, paths, at = 2) => [
  { ...dispatch(id, at, { role: 'planner', persona: persona('Vera', 'builder') }), task },
  back(id, at + 1, { ...DONE, spec: 'docs/spec.md', paths }),
];

/** The gift card shop of the RFC: the catalog, the balance and the mail are free to start, and paying with a card waits for the balance. */
export const GIFT = [
  taskOf(61, { title: 'Catalog page', paths: ['src/catalog/**'] }),
  taskOf(62, { title: 'Card balance', paths: ['src/payments/**'] }),
  taskOf(63, { title: 'Code by e-mail', paths: ['src/mail/**'] }),
  taskOf(64, { title: 'Pay with a card', paths: ['src/checkout/**'], blockedBy: [62] }),
];

/** A repo that has committed what the host has: `config`, `map` and `files`. The ledgers are not part of it. */
export function repoWith({ config, map, files } = {}) {
  return makeRepo({
    '.gitignore': '.loopwright/ledgers/\n', ...files,
    ...(config === undefined ? {} : { '.loopwright/config.json': config }), ...(map === undefined ? {} : { '.loopwright/map.yml': map }),
  });
}

/** `{ [rfc]: events }` written as the ledgers of `root`. */
export function writeLedgers(root, ledgers) {
  for (const [rfc, events] of Object.entries(ledgers)) {
    const file = join(dirname(ledgerFile(root, root)), `rfc-${rfc}.jsonl`);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, events.map((event) => JSON.stringify(event)).join('\n') + '\n');
  }
  return root;
}

export const shop = (ledgers, host) => writeLedgers(repoWith(host), ledgers);

export const next = (root, ...args) => callLoop(['next', '--rfc', '12', ...args], { root, home: root });
export const nextJson = async (root) => JSON.parse((await next(root, '--json')).out);
export const paths = (root, ...args) => callLoop(['paths', '--rfc', '12', ...args], { root, home: root });
