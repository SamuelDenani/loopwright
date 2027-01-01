import { describe, it, expect } from 'vitest';
import { boardCtx, rfcWithTasks, piece, writes } from './board-ctx.mjs';
import { repoRoutes } from './fake-repo.mjs';
import { prOf } from './fake-pulls.mjs';

// The RFC is #1, One is #2, Two is #3 (the mirror makes the issues in the order of the writes).
const scene = async (body, { base = 'main' } = {}) => {
  const repo = repoRoutes({ pulls: [prOf(9, { merged: true, body, base })] });
  const board = await boardCtx({ tracker: 'integration: agentistics', repo });
  const made = await rfcWithTasks(board, 'One', 'Two');
  board.fake.addSession('sess-1');
  board.ctx.env.AGENTOP_MANAGED_ID = 'sess-1';
  return { board, ...made };
};
const finish = (board, ref) => board.run('finish', ref, '--pr', '9');

describe('A3: finish finds the task through the index', () => {
  it('the Loopwright-Task line decides over the issue line', async () => {
    const probe = await scene('x');
    const { board, tasks } = await scene(`Closes #3\nLoopwright-Task: agentask:${probe.tasks[0]}`);
    const result = await finish(board, tasks[0]);
    expect([result.code, piece(board, tasks[0]).status, piece(board, tasks[1]).status]).toEqual([0, 'done', 'todo']);
  });

  it('refuses the other task, naming the one the line carries, and writes nothing', async () => {
    const probe = await scene('x');
    const { board, tasks } = await scene(`Closes #3\nLoopwright-Task: agentask:${probe.tasks[0]}`);
    const [seen, wrote] = [board.fake.requests.length, writes(board).length];
    const result = await finish(board, tasks[1]);
    expect([result.code, board.fake.requests.length, writes(board).length, piece(board, tasks[1]).status]).toEqual([1, seen, wrote, 'todo']);
    expect(result.out).toContain(tasks[0]);
    expect(result.out).toContain(`Loopwright-Task: agentask:${tasks[1]}`);
  });

  it('with only an issue line, the task of that issue finishes and the other is refused', async () => {
    const { board, tasks } = await scene('Part of #3');
    const [seen, wrote] = [board.fake.requests.length, writes(board).length];
    const refused = await finish(board, tasks[0]);
    expect([refused.code, board.fake.requests.length, writes(board).length, piece(board, tasks[0]).status]).toEqual([1, seen, wrote, 'todo']);
    expect(refused.out).toContain(tasks[1]);
    const done = await finish(board, tasks[1]);
    expect([done.code, piece(board, tasks[1]).status]).toEqual([0, 'done']);
  });

  it('an issue that no task mirrors says nothing, so finish goes on as before', async () => {
    const { board, tasks } = await scene('Closes #99');
    expect([(await finish(board, tasks[0])).code, piece(board, tasks[0]).status]).toEqual([0, 'done']);
  });

  it('for a card, the issue of the card finishes the landing piece', async () => {
    const { board, rfc, landing, tasks } = await scene('Closes #1');
    tasks.forEach((task) => { piece(board, task).status = 'done'; });
    const result = await finish(board, rfc);
    expect([result.code, piece(board, landing).status]).toEqual([0, 'done']);
  });
});
