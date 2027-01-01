// reconcile on the board: the cards of the RFC against the PRs that carry their trailers.
import { TrackerError } from '../lib/errors.mjs';
import { withReport } from '../lib/board-run.mjs';
import { defaultBranch, pullsSince } from '../lib/pulls.mjs';
import { safe } from '../lib/safe.mjs';
import { reconcileTasks } from '../lib/reconcile.mjs';
import { findByCard, findByIssue } from '../lib/rfc-folder.mjs';
import { repoName } from '../lib/repo.mjs';
import { carriedBy } from '../lib/trailers.mjs';
import { syncIssues } from './mirror.mjs';
import { OPEN } from './agentask-where.mjs';

// What is asked, in this order, so that a failure changes nothing: the card and GitHub, then the queue, then the card again.
// `replay` and `finish` are the adapter's own, so a PR is finished by the same code as `tracker finish`.
export async function reconcile(env, rfc, { replay, finish }) {
  const { ctx, board } = env;
  const folder = findByCard(ctx.root, rfc);
  if (!folder) throw new TrackerError(`No RFC folder holds ${rfc} in this checkout, so its tasks are not known. Check out the branch that carries the RFC, then run reconcile again.`, 1);
  const since = Date.parse((await board.card(rfc)).card.createdAt) || 0;
  const pulls = await pullsSince(ctx, since);
  const branch = await defaultBranch(ctx);
  const { report, stopped } = await replay();
  return withReport(report, async () => {
    if (stopped) throw stopped;
    const landing = folder.index.landing;
    const known = [landing, ...folder.index.tasks.map((task) => task.ref)];
    // A status that a person added is not one to finish from. The board has no sign that a person reopened a piece, so that case cannot be told.
    const own = (status) => ([...OPEN, 'done', 'abandoned'].includes(status) ? undefined : `its status is "${safe(status)}", which a person gave it`);
    const tasks = (await board.card(rfc)).pieces.filter((piece) => known.includes(piece.id)).map((piece) => ({
      ref: piece.id, shown: piece.id, state: piece.status, held: own(piece.status), landing: piece.id === landing, names: piece.id === landing ? [piece.id, rfc] : [piece.id],
    }));
    return reconcileTasks({
      rfc, tasks, pulls, branch, names: (pull) => carriedBy(pull.body, (n) => findByIssue(ctx.root, n, repoName(ctx))?.ref),
      finish: (task, pull) => finish(task.landing ? rfc : task.ref, pull.number),
      also: async () => (env.mirrored || folder.index.issue ? syncIssues(env, folder, rfc, await board.card(rfc)) : []),
    });
  });
}
