/**
 * Follows docs/loopwright/tracker.md: the commands of its bash blocks are run, in order, against the fake board,
 * with the board alone or with the board mirrored in issues.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { boardCtx } from './board-ctx.mjs';
import { ok, issue } from './fake-gh.mjs';
import { LIST, prOf } from './fake-pulls.mjs';
import { repoRoutes } from './fake-repo.mjs';

export const PAGE = join(resolve(import.meta.dirname, '../../..'), 'docs/loopwright/tracker.md');
export const page = readFileSync(PAGE, 'utf8');
export const MODES = ['board alone', 'board with issues'];

export const blocks = (lang) => [...page.matchAll(new RegExp(`^\`\`\`${lang}\\n([\\s\\S]*?)^\`\`\``, 'gm'))].map(([, body]) => body);
const SHELL = /^node \.loopwright\/tracker\/cli\.mjs (.+)$/;
export const lines = blocks('bash').flatMap((block) => block.split('\n')).filter((line) => line.trim() && !line.startsWith('#'));
export { SHELL };
const words = (line) => (line.match(/"[^"]*"|\S+/g) ?? []).map((word) => word.replace(/^"|"$/g, ''));

// The page says: the first line a command prints is the reference to use in the lines after it.
const FILLED = { add: 'add-task', rfc: 'create-rfc' };

// The page tells a person to write each text in a file first: the test writes one the first time a name is used.
function textFile(root, name) {
  const path = join(root, name);
  if (!existsSync(path)) writeFileSync(path, `Text of ${name}\n`);
  return path;
}

export async function follow(mode) {
  let trailer = '';
  const pull = { merged: true, base: 'main' };
  const pr = () => ({ number: 7, merged: pull.merged, base: { ref: pull.base }, html_url: 'https://github.com/o/r/pull/7', body: trailer });
  const routes = {
    'GET pulls/7': () => ok(pr()),
    'GET repos/up/proj/issues/7': ok(issue(7)),
    [`GET ${LIST}1`]: () => ok([prOf(7, { merged: true, body: trailer })]),
  };
  // The RFC is issue #1, the tasks are #2 and #3.
  const repo = mode === MODES[1] ? repoRoutes({ more: routes }) : undefined;
  const board = await boardCtx(repo ? { tracker: 'integration: agentistics', repo } : { gh: routes });
  board.fake.addSession('sess-1');
  board.ctx.env.AGENTOP_MANAGED_ID = 'sess-1';
  const filled = { rfc: '', 'task-1': '', 'task-2': '' };
  const outcome = [];
  for (const line of lines) {
    const [command, ...args] = words(SHELL.exec(line)?.[1] ?? line);
    const argv = [command, ...args].map((word) => filled[word.replace(/^<|>$/g, '')] ?? word);
    const at = argv.indexOf('--body-file') + 1;
    if (at) argv[at] = textFile(board.ctx.root, argv[at]);
    const result = await board.run(...argv);
    outcome.push({ line, code: result.code, out: result.out });
    const first = result.out.split('\n')[0];
    if (command === FILLED.rfc) filled.rfc = first;
    if (command === FILLED.add) filled[filled['task-1'] ? 'task-2' : 'task-1'] = first;
    if (command === 'trailer' && !args.includes('--repo')) trailer = result.out;
  }
  return { outcome, repo };
}

