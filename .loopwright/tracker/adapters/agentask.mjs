import { BoardRefusal, checkVersion, createBoard } from '../lib/board.mjs';
import { TrackerError } from '../lib/errors.mjs';
import { explain } from '../lib/refusals.mjs';
import { readText } from '../lib/rfc-folder.mjs';
import { readSettings, resolveSettings } from '../lib/settings.mjs';
import { finish } from './agentask-finish.mjs';
import { release, renew, start } from './agentask-lease.mjs';
import { block, pr } from './agentask-pr.mjs';
import { showCard, showPiece } from './agentask-read.mjs';
import { addTask } from './agentask-tasks.mjs';
import { comment, createRfc, write } from './agentask-write.mjs';

const NEEDED = ['todo', 'in_progress', 'in_review', 'blocked', 'done'];

async function check({ board, url }) {
  let version;
  let have;
  try {
    version = await board.version();
    checkVersion(version);
    have = (await board.statuses()).map((status) => status.id);
  } catch (error) {
    if (!(error instanceof BoardRefusal)) throw error;
    throw new TrackerError(`${url} answered, but it is not an Agentistics board that Loopwright can use (HTTP ${error.status}: ${error.reason}). Check tracker.agentask.url in ~/.loopwright/config.yml, or use --tracker github.`, 3);
  }
  const gone = NEEDED.find((id) => !have.includes(id));
  if (gone) throw new TrackerError(`The board at ${url} has no status "${gone}", which Loopwright uses. Add it on the board (Settings), or use --tracker github.`);
  return `agentask: ${url} answers, Agentistics ${version}`;
}

// A card or piece the board does not know is usually the wrong machine: a board lives on one machine.
const guarded = (url, run) => async (...args) => {
  try {
    return await run(...args);
  } catch (error) {
    if (!(error instanceof BoardRefusal) || error.status !== 404) throw error;
    const what = typeof args[0] === 'string' ? args[0] : 'The card';
    throw new TrackerError(`${what} is not on the board at ${url}. A board lives on one machine, so this may be the wrong machine, or the card was removed. Check tracker.agentask.url in ~/.loopwright/config.yml.`, 1);
  }
};

// A refusal of the board is told by what it means; a merge that has happened stands whatever the board says.
const explained = (run, merged) => async (...args) => {
  try {
    return await run(...args);
  } catch (error) {
    throw explain(error, { merged });
  }
};

export function agentaskAdapter(ctx) {
  const { url } = resolveSettings(readSettings(ctx));
  const env = { ctx, url, board: createBoard({ url, fetch: ctx.fetch }) };
  const methods = {
    check: () => check(env),
    show: (ref) => (ref.startsWith('s-') ? showPiece : showCard)(env.board, ctx, url, ref),
    text: async (ref) => readText(ctx.root, ref),
    createRfc: (options) => createRfc(env, options),
    write: (ref, options) => write(env, ref, options),
    addTask: (ref, options) => addTask(env, ref, options),
    comment: (ref, options) => comment(env, ref, options),
    trailer: async (ref) => `Loopwright-Task: agentask:${ref}`,
    start: (ref) => start(env, ref),
    renew: (ref) => renew(env, ref),
    release: (ref) => release(env, ref),
    pr: (ref, options) => pr(env, ref, options),
    block: (ref, options) => block(env, ref, options),
    finish: (ref, options) => finish(env, ref, options),
  };
  return Object.fromEntries(Object.entries(methods).map(([name, run]) => [name, guarded(url, explained(run, name === 'finish'))]));
}
