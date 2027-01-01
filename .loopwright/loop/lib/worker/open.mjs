/** `loop worker open <dispatch>`: one Agentistics session for one dispatch of the ledger, opened once. */
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { readRfc, shown } from '../ledger/ids.mjs';
import { approvalProblems } from '../ledger/approval.mjs';
import { git } from '../ledger/git.mjs';
import { dispatchOf, isOpen, notDone } from '../ledger/keys.mjs';
import { place } from '../ledger/place.mjs';
import { readLedger, record } from '../ledger/record.mjs';
import { refused } from '../refusal.mjs';
import { readSettings, resolveWorkers } from '../../../tracker/lib/settings.mjs';
import { check, shown as cut } from './check.mjs';
import { LIVE } from './live.mjs';
import { fileProblems, prepare, undo } from './open-files.mjs';
import { sessionArgs, sessionOf, started } from './open-start.mjs';
import { AGENTOP_TIMEOUT_MS, withWorkerLock } from './worker-lock.mjs';
import { OPEN_USAGE } from './usage.mjs';

// A call that was killed leaves its child running for as long as agentop may take: an opening younger than that may still be starting.
const YOUNG_MS = 1.5 * AGENTOP_TIMEOUT_MS;
const problem = (what) => refused([{ rule: 'worker-open', what }]);

function parse(argv) {
  try {
    const { values, positionals } = parseArgs({ args: argv, options: { rfc: { type: 'string' }, workers: { type: 'string' } }, strict: true, allowPositionals: true });
    return positionals.length === 1 && /^d\d+$/.test(positionals[0]) && readRfc(values.rfc) !== undefined ? { id: positionals[0], rfc: readRfc(values.rfc), workers: values.workers } : undefined;
  } catch {
    return undefined;
  }
}

// The workers that keep this one out of the worktree: one role at a time, except reviewers.
function rivalsOf(state, dispatch, cwd) {
  return Object.entries(state.workers)
    .filter(([other, one]) => other !== dispatch.id && LIVE.includes(one.state) && one.cwd === cwd)
    .filter(([other]) => {
      const rival = dispatchOf(state, other);
      return rival && isOpen(rival) && !(dispatch.role === 'reviewer' && rival.role === 'reviewer');
    })
    .map(([other]) => `${other} is open in this worktree: one role at a time, except reviewers`);
}

// The worktree: a linked one, on the branch of the task, with no other worker in it.
function worktreeProblems(state, dispatch, root, cwd) {
  const [dir, common] = (git(root, ['rev-parse', '--path-format=absolute', '--git-dir', '--git-common-dir']) ?? '').split('\n');
  const found = [];
  if (!common || dir === common) found.push('this is not a linked worktree: open the worker in the worktree of its task, never in the main checkout');
  if (!(git(root, ['branch', '--show-current']) ?? '').startsWith(`task/${dispatch.task}-`)) found.push(`this worktree is not on a branch of ${shown(dispatch.task)} (task/${dispatch.task}-...)`);
  return [...found, ...rivalsOf(state, dispatch, cwd)];
}

function problemsOf(state, id, ctx, cwd) {
  const dispatch = dispatchOf(state, id);
  if (!dispatch) return [`there is no dispatch ${id} on this ledger`];
  const packages = existsSync(join(ctx.root, '.loopwright/node_modules')) ? [] : ['the packages of .loopwright are not installed in this worktree, and the worker needs its own loop CLI to hand its answer in: run npm ci --prefix .loopwright'];
  return [
    ...(isOpen(dispatch) ? [] : [`${id} is not open: ${notDone(dispatch) ?? 'it came back done'}`]),
    ...approvalProblems(state.tasks[dispatch.task]), ...worktreeProblems(state, dispatch, ctx.root, cwd), ...packages, ...fileProblems(ctx.root, dispatch),
    ...(existsSync(dispatch.prompt) ? [] : [`the prompt file of ${id} is gone: ${dispatch.prompt}`]),
  ];
}

const opened = (id, session, ready = true) => ({ code: 0, out: `${id} opened as session ${cut(session ?? '')}${ready ? '' : '\nNOTE worker-open: agentop says the session is not ready, it may need a person at its window.'}` });

/** A recorded `opening` is first looked up in the list of sessions, in the folder that the ledger recorded: the child outlives a parent that was killed. */
async function recovery(ctx, found, args, asked) {
  const row = sessionOf(ctx, { id: args.id, cwd: asked.cwd });
  if (row.problem) return problem(`${args.id} was being opened and agentop cannot say whether it started (${row.problem}): run it again when agentop answers`);
  if (row.id) return record(found.file, () => ({ event: event(ctx, args.id, 'opened', asked.cwd, { session: row.id }) })).then(() => opened(args.id, row.id));
  const young = ctx.now - Date.parse(asked.at) < YOUNG_MS;
  return young ? problem(`${args.id} may still be starting (its opening was recorded at ${asked.at}, and fewer than ${YOUNG_MS / 60_000} minutes have passed by this clock, or the clock went back): run it again in a minute`) : undefined;
}

const event = (ctx, dispatch, state, cwd, more = {}) => ({ type: 'worker', at: ctx.now.toISOString(), dispatch, state, cwd, ...more });

// Anything that throws before `opening` is on the ledger takes away what was written.
async function prepared(ctx, found, args, { dispatch, cwd }, made) {
  try {
    const gaps = prepare({ root: ctx.root, dispatch, rfc: args.rfc, prompt: readFileSync(dispatch.prompt, 'utf8') }, made);
    if (gaps.length === 0) await record(found.file, () => ({ event: event(ctx, args.id, 'opening', cwd) }));
    return gaps;
  } catch (error) {
    undo(made);
    throw error;
  }
}

async function start(ctx, found, args, state, cwd) {
  const dispatch = dispatchOf(state, args.id);
  const made = [];
  const gaps = await prepared(ctx, found, args, { dispatch, cwd }, made);
  if (gaps.length > 0) return (undo(made), refused(gaps.map((what) => ({ rule: 'worker-open', what }))));
  const write = (now, more) => record(found.file, () => ({ event: event(ctx, args.id, now, cwd, more) }));
  const result = started(ctx, sessionArgs({ cwd, dispatch, rfc: args.rfc }));
  if (result.id) return (await write('opened', { session: result.id }), opened(args.id, result.id, result.ready));
  if (result.unclear) return problem(`agentop did not answer in a way that can be read (${result.unclear}), so ${args.id} may have started: run it again, it looks for the session first`);
  undo(made);
  const why = result.waiting ?? result.failed;
  await write(result.waiting ? 'waiting' : 'failed', { why });
  return problem(result.waiting ? `no room for ${args.id} now (${why}): it waits, run the same command again later` : `agentop did not start ${args.id} (${why}): nothing was left in the worktree`);
}

async function locked(ctx, found, args) {
  const cwd = realpathSync(ctx.root);
  const { state } = readLedger(found.file);
  const one = state.workers[args.id];
  if (['opened', 'asked'].includes(one?.state) && isOpen(dispatchOf(state, args.id))) return opened(args.id, one.session);
  if (one?.state === 'opening' && one.cwd !== cwd) return problem(`${args.id} is being opened from ${one.cwd}: run it from there, so that the session is looked for in its folder`);
  const problems = problemsOf(state, args.id, ctx, cwd);
  if (problems.length > 0) return refused(problems.map((what) => ({ rule: 'worker-open', what })));
  return (one?.state === 'opening' && (await recovery(ctx, found, args, one))) || start(ctx, found, args, state, cwd);
}

export async function open(argv, ctx) {
  const args = parse(argv);
  if (!args) return { code: 2, out: OPEN_USAGE };
  const found = place(ctx, args.rfc);
  if (found.problems) return refused(found.problems);
  const mine = ctx.env.AGENTOP_MANAGED_ID?.trim();
  const theirs = mine && Object.entries(readLedger(found.file).state.workers).find(([, one]) => one.session === mine);
  if (theirs) return problem(`this is the session of worker ${theirs[0]}, and a worker opens no other: ask the leader to open ${args.id}`);
  if (resolveWorkers({ ...readSettings(ctx), flag: args.workers, managed: ctx.env.AGENTOP_MANAGED_ID }).provider === 'subagent') return problem(`${args.id} is opened as a subagent, because workers is subagent: run with --workers agentistics to open it as a session`);
  const checked = check(args.workers ? ['--workers', args.workers] : [], ctx);
  return checked.code === 0 ? withWorkerLock(found.file, () => locked(ctx, found, args)) : checked;
}
