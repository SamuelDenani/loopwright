import { describe, it, expect } from 'vitest';
import { boardCtx, rfcWithTasks, piece } from './board-ctx.mjs';
import { repoRoutes } from './fake-repo.mjs';
import { prOf } from './fake-pulls.mjs';

// The RFC is #1, One is #2, Two is #3 (the mirror makes the issues in the order of the writes).
const scene = async (pulls) => {
  const repo = repoRoutes({ pulls });
  const board = await boardCtx({ tracker: 'integration: agentistics', repo });
  const made = await rfcWithTasks(board, 'One', 'Two');
  board.fake.addSession('sess-1');
  board.ctx.env.AGENTOP_MANAGED_ID = 'sess-1';
  return { board, ...made };
};

describe('A3: reconcile finds the task through the index', () => {
  it('the Loopwright-Task line decides, an issue line alone finds the task, an unknown issue names nothing', async () => {
    const probe = await scene([]);
    const { board, rfc, tasks } = await scene([
      prOf(11, { merged: true, body: `Closes #3\nLoopwright-Task: agentask:${probe.tasks[0]}` }),
      prOf(12, { merged: true, body: 'Part of #3' }),
      prOf(13, { merged: true, body: 'Closes #99' }),
    ]);
    const result = await board.run('reconcile', rfc);
    const lines = result.out.split('\n');
    expect(result.code).toBe(0);
    expect(lines.filter((line) => line.startsWith(`${tasks[0]}:`))).toEqual([expect.stringMatching(/finished.*PR #11/)]);
    expect(lines.filter((line) => line.startsWith(`${tasks[1]}:`))).toEqual([expect.stringMatching(/finished.*PR #12/)]);
    expect(result.out).not.toContain('#13');
    expect([piece(board, tasks[0]).status, piece(board, tasks[1]).status]).toEqual(['done', 'done']);
  });
});
