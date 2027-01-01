import { BoardRefusal, checkVersion, createBoard } from '../lib/board.mjs';
import { BoardDown, TrackerError } from '../lib/errors.mjs';
import { appendEntry, replayQueue } from '../lib/queue.mjs';
import { explain } from '../lib/refusals.mjs';
import { readText } from '../lib/rfc-folder.mjs';
import { readSettings, resolveSettings } from '../lib/settings.mjs';
import { finish, resolveFinish } from './agentask-finish.mjs';
import { reconcile } from './agentask-reconcile.mjs';
import { release, renew, start } from './agentask-lease.mjs';
import { block, pr, resolveBlock, resolvePr } from './agentask-pr.mjs';
import { showCard, showPiece } from './agentask-read.mjs';
import { closeIssue, ready, trailer } from './mirror.mjs';
import { link, upstreamLine } from './upstream.mjs';
import { addTask } from './agentask-tasks.mjs';
import { comment, createRfc, resolveComment, write } from './agentask-write.mjs';

const NEEDED = ['todo', 'in_progress', 'in_review', 'blocked', 'done'];

async function check(env) {
  const { board, url, mirrored } = env;
  let version;
  let have;
  try {
    version = await board.version();
    checkVersion(version);
    have = (await board.statuses()).map((status) => status.id);
  } catch (error) {
    if (!(error instanceof BoardRefusal)) throw error;
    throw new BoardDown(`${url} answered, but it is not an Agentistics board that Loopwright can use (HTTP ${error.status}: ${error.reason}). Check tracker.agentask.url in ~/.loopwright/config.yml, or use --tracker github.`, { url, why: `HTTP ${error.status}: ${error.reason}` });
  }
  const gone = NEEDED.find((id) => !have.includes(id));
  if (gone) throw new TrackerError(`The board at ${url} has no status "${gone}", which Loopwright uses. Add it on the board (Settings), or use --tracker github.`);
  if (mirrored) await ready(env);
  return `agentask: ${url} answers, Agentistics ${version}`;
}

// What a person is told about a failure: a refusal by what it means (a merge that has happened stands whatever the board says), and a card or piece the board does not know
// by where it may be, since a board lives on one machine.
const told = (url, run, merged = () => false) => async (...args) => {
  try {
    return await run(...args);
  } catch (caught) {
    const error = explain(caught, { merged: merged(...args) });
    if (!(error instanceof BoardRefusal) || error.status !== 404) throw error;
    const what = typeof args[0] === 'string' ? args[0] : (args[0]?.ref ?? 'The card');
    throw new TrackerError(`${what} is not on the board at ${url}. A board lives on one machine, so this may be the wrong machine, or the card was removed. Check tracker.agentask.url in ~/.loopwright/config.yml.`, 1);
  }
};

// The four changes that wait for a board that is down. Each is in two halves: `resolve` asks GitHub and this checkout, `apply` asks only the board.
const QUEUED = { comment: [resolveComment, comment], pr: [resolvePr, pr], block: [resolveBlock, block], finish: [resolveFinish, finish] };

export function agentaskAdapter(ctx) {
  const { url, mirrored } = resolveSettings(readSettings(ctx));
  const env = { ctx, url, mirrored, board: createBoard({ url, fetch: ctx.fetch }) };
  const resolve = async (command, ref, input) => ({ at: ctx.now().toISOString(), command, ref, ...(await QUEUED[command][0](env, ref, input)) });
  const apply = (entry, options) => QUEUED[entry.command][1](env, entry, options);
  const applied = told(url, apply, (entry) => entry.command === 'finish');
  // Only the direct path closes the issue: `replay` uses `applied`, so a queued finish touches nothing on GitHub.
  const finished = async (entry, options) => {
    const said = await applied(entry, options);
    return entry.command === 'finish' ? [said, ...(await closeIssue(env, entry))].join('\n') : said;
  };
  const methods = {
    check: () => check(env),
    show: (ref) => (ref.startsWith('s-') ? showPiece : showCard)(env.board, ctx, url, ref),
    text: async (ref) => readText(ctx.root, ref),
    createRfc: (options) => createRfc(env, options),
    write: (ref, options) => write(env, ref, options),
    addTask: (ref, options) => addTask(env, ref, options),
    trailer: async (ref, input) => (input.repo ? upstreamLine(ctx, ref, input.repo) : trailer(env, ref, input)),
    link: async (ref, input) => link(ctx, ref, input),
    start: (ref) => start(env, ref),
    renew: (ref) => renew(env, ref),
    release: (ref) => release(env, ref),
    // The other three commands that wait are always run in two halves, by `resolve` and `apply`.
    finish: async (ref, input) => finished(await resolve('finish', ref, input)),
  };
  const wrapped = Object.fromEntries(Object.entries(methods).map(([name, run]) => [name, told(url, run, () => name === 'finish')]));
  const replay = () => replayQueue(ctx, applied);
  const reconciled = (ref) => reconcile(env, ref, { replay, finish: (task, pr) => wrapped.finish(task, { pr }) });
  return { ...wrapped, reconcile: told(url, reconciled), resolve, apply: finished, replay, append: (entry) => appendEntry(ctx, entry) };
}
