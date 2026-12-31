/** `loop paths --rfc <N> --task <id> [--diff] [--json]`: the paths of a task set against what runs, and in its worktree against the real diff. */
import { takeFlag, usage } from '../lib/onboard-io.mjs';
import { refused } from '../lib/refusal.mjs';
import { changedFiles, changedOnBase, refOf } from '../lib/ledger/diff.mjs';
import { judgeDiff } from '../lib/ledger/diff-judge.mjs';
import { readRfc, readTask, shown } from '../lib/ledger/ids.mjs';
import { checkPlan } from '../lib/ledger/paths-check.mjs';
import { pendingOf } from '../lib/ledger/pending.mjs';
import { clashProblems, diffLines, goesLines, planLines } from '../lib/ledger/paths-text.mjs';
import { mergedOf, readRepo, runningOf, sharedOf, tornNotes } from '../lib/ledger/repo.mjs';

export const summary = 'The paths of a task against what runs, and with --diff against the files its branch really changed. --rfc <N> --task <id>, --json.';

const USAGE = 'loop paths --rfc <N> --task <id> [--diff] [--json]';

function parse(argv) {
  const { rest: a, value: rfc } = takeFlag(argv, '--rfc');
  const { rest: b, value: task } = takeFlag(a, '--task');
  const diff = b.includes('--diff');
  const json = b.includes('--json');
  const wrong = [readRfc(rfc) === undefined, readTask(task) === undefined, b.some((arg) => arg !== '--diff' && arg !== '--json')];
  return wrong.some(Boolean) ? null : { rfc: readRfc(rfc), task: readTask(task), diff, json };
}

/** The real diff of this worktree, judged against the declared paths and against what runs and what merged. */
function diffOf(ctx, { own, found, running, ledgers, shared, forces }) {
  const changed = changedFiles(ctx.root, own.state.base);
  const merged = mergedOf(ledgers).filter(({ id }) => id !== found.task);
  const others = [...running.map((one) => ({ ...one, status: 'running', sharedChanged: [] })), ...pendingOf(ctx.root, merged, shared)];
  const judged = judgeDiff({ id: found.task, changed, paths: found.paths, shared, others, forces, baseChanged: changedOnBase(ctx.root, own.state.base), order: found.order });
  return { judged, base: own.state.base, ref: refOf(ctx.root, own.state.base), changed };
}

/** The ledgers, the ledger of the RFC and the task, or `{ problems }`. */
function find({ rfc, task }, ctx) {
  const repo = readRepo(ctx);
  if (repo.problems) return repo;
  const own = repo.ledgers.find((one) => one.rfc === rfc);
  const fail = (what) => ({ problems: [{ rule: 'paths', what }] });
  if (own === undefined) return fail(`RFC ${rfc} has no ledger in this repo`);
  return own.state.tasks[task]?.registered ? { ledgers: repo.ledgers, own, task: own.state.tasks[task] } : fail(`task ${shown(task)} is not registered in RFC ${rfc}`);
}

/** `{ found, lines, problems, real }`: the declared paths against what runs and, when asked, the real diff. */
function check(args, ctx, { ledgers, own, task }) {
  // A force is recorded where its task is registered, and task numbers are the repo's own: every ledger is read, since a task of another RFC may have been forced over this one.
  const [shared, forces] = [sharedOf(ctx.root), ledgers.flatMap(({ state }) => state.forces)];
  const running = runningOf(ledgers).filter(({ id }) => id !== task.id);
  const found = checkPlan({ rfc: args.rfc, task, state: own.state, running, shared, forces });
  const real = args.diff ? diffOf(ctx, { own, found, running, ledgers, shared, forces }) : null;
  const more = real && diffLines(real.judged, { base: real.ref, files: real.changed.length, own: args.rfc, id: found.task });
  const problems = [...clashProblems(found, args.rfc), ...(more?.problems ?? [])];
  const goes = [...goesLines(found, args.rfc), ...(more?.goes ?? [])];
  const lines = [...planLines(found), ...(more?.lines ?? []), ...goes, ...(problems.length === 0 ? [`Nothing ${goes.length > 0 ? 'else ' : ''}collides with what runs.`] : [])];
  return { found, lines, problems, real };
}

export function run(argv, ctx) {
  const args = parse(argv);
  if (args === null) return usage(USAGE);
  const facts = find(args, ctx);
  if (facts.problems) return refused(facts.problems);
  const { found, lines, problems, real } = check(args, ctx, facts);
  const code = problems.length === 0 ? 0 : 1;
  if (args.json) return { code, out: JSON.stringify({ ...found, ok: code === 0, ...(real ? { diff: { base: real.base, ref: real.ref, changed: real.changed, ...real.judged } } : {}) }) };
  return { code, out: [...lines, ...problems.map(({ rule, what }) => `REFUSED ${rule}: ${what}`), ...tornNotes(facts.ledgers)].join('\n') };
}
