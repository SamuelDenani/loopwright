/** The scenes that the tests of the mirrored cases in tracker.md share. */
import { boardCtx, rfcWithTasks, writes } from './board-ctx.mjs';
import { repoRoutes } from './fake-repo.mjs';
import { prOf } from './fake-pulls.mjs';
import { page } from './doc-follow.mjs';

export const sectionOf = (title) => page.split(/^## /m).find((part) => part.startsWith(`${title}\n`)) ?? '';

// The RFC is #1, One is #2, Two is #3.
export const scene = async (pulls = []) => {
  const repo = repoRoutes({ pulls });
  const board = await boardCtx({ tracker: 'integration: agentistics', repo });
  const made = await rfcWithTasks(board, 'One', 'Two');
  board.fake.addSession('sess-1');
  board.ctx.env.AGENTOP_MANAGED_ID = 'sess-1';
  return { board, repo, ...made };
};
export const carrying = async () => {
  const probe = await scene();
  return scene([prOf(9, { merged: true, body: `Closes #2\nLoopwright-Task: agentask:${probe.tasks[0]}` })]);
};
export const fresh = async () => {
  const repo = repoRoutes();
  const board = await boardCtx({ tracker: 'integration: agentistics', repo });
  const card = (await board.run('create-rfc', '--title', 'My RFC', '--body-file', board.file('The idea'))).out.split('\n')[0];
  const write = () => board.run('write', card, '--body-file', board.file('# My RFC\n\nThe plan.'));
  const task = () => board.run('add-task', card, '--title', 'One', '--body-file', board.file('Text of One'));
  return { repo, board, card, write, task };
};
export const reconciled = async (prep) => {
  const made = await scene();
  prep(made);
  const before = writes(made.board).length;
  const result = await made.board.run('reconcile', made.rfc);
  return { ...made, result, wrote: writes(made.board).length - before };
};
