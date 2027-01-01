import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it, expect } from 'vitest';
import { boardCtx, rfcWithTasks, piece, writes } from './board-ctx.mjs';
import { repoRoutes } from './fake-repo.mjs';
import { prOf } from './fake-pulls.mjs';
import { agentaskAdapter } from '../../tracker/adapters/agentask.mjs';

// The RFC is #1, One is #2, Two is #3 (the mirror makes the issues in the order of the writes).
const scene = async (body, { base = 'main' } = {}) => {
  const repo = repoRoutes({ pulls: [prOf(9, { merged: true, body, base })] });
  const board = await boardCtx({ tracker: 'integration: agentistics', repo });
  const made = await rfcWithTasks(board, 'One', 'Two');
  board.fake.addSession('sess-1');
  board.ctx.env.AGENTOP_MANAGED_ID = 'sess-1';
  return { board, repo, ...made };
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

// Every write of a run, in order, each as 'board' or 'repo' (as mirror-again.test.mjs does).
const ordered = (board) => {
  const order = [];
  const { requests } = board.fake;
  const push = requests.push.bind(requests);
  requests.push = (request) => { if (request.method !== 'GET') order.push('board'); return push(request); };
  const calls = board.calls;
  const callPush = calls.push.bind(calls);
  calls.push = (call) => { if (call.method !== 'GET') order.push(`repo ${call.method} ${call.path}`); return callPush(call); };
  return order;
};
const carry = (tasks) => `Closes #2\nLoopwright-Task: agentask:${tasks[0]}`;
const carrying = async () => {
  const probe = await scene('x');
  return scene(carry(probe.tasks));
};

describe('finish and the issue (A4)', () => {
  it('writes the board first, then comments, then closes the issue as completed', async () => {
    const { board, repo, tasks } = await carrying();
    const order = ordered(board);
    const result = await finish(board, tasks[0]);
    expect(result.code).toBe(0);
    expect(order[0]).toBe('board');
    expect(order.slice(order.findIndex((entry) => entry.startsWith('repo')))).toEqual(['repo POST issues/2/comments', 'repo PATCH issues/2']);
    expect(repo.comments(2).map((c) => c.body)).toEqual(['done in #9, merged into main']);
    expect(repo.issues[1]).toMatchObject({ state: 'closed', state_reason: 'completed' });
    expect(result.out.split('\n')[0]).toBe(`${tasks[0]}: done, PR #9 merged into main`);
    expect(result.out.split('\n').at(-1)).toMatch(/^#2: closed/);
  });

  it('GitHub failing in between is a line, and running it again closes with one comment', async () => {
    const { board, repo, tasks } = await carrying();
    repo.failOn('PATCH issues/2');
    const first = await finish(board, tasks[0]);
    expect([first.code, piece(board, tasks[0]).status, repo.issues[1].state, repo.comments(2)]).toMatchObject([0, 'done', 'open', [{}]]);
    const last = first.out.split('\n').at(-1);
    expect(last).toContain('#2 is still open');
    expect(last).toContain('Run finish again');
    const again = await finish(board, tasks[0]);
    expect(again.code).toBe(0);
    expect(again.out).toContain('already done');
    expect(repo.issues[1].state).toBe('closed');
    expect(repo.comments(2)).toHaveLength(1);
  });

  it('an issue that the PR closed is not touched again, and a done task with an open issue is closed', async () => {
    const { board, repo, tasks } = await carrying();
    repo.close(2);
    const before = writes(board).length;
    expect((await finish(board, tasks[0])).code).toBe(0);
    expect(writes(board)).toHaveLength(before);
    repo.reopen(2);
    expect((await finish(board, tasks[0])).code).toBe(0);
    expect(repo.issues[1].state).toBe('closed');
  });

  it('the landing piece names no issue', async () => {
    const { board, rfc, tasks } = await scene('Closes #1');
    tasks.forEach((task) => { piece(board, task).status = 'done'; });
    const before = writes(board).length;
    const seen = board.calls.length;
    const result = await finish(board, rfc);
    expect(result.code).toBe(0);
    expect(writes(board)).toHaveLength(before);
    expect(board.calls.slice(seen).filter((call) => /issues\//.test(call.path))).toEqual([]);
  });

  it('the board alone makes no call to GitHub for the issue', async () => {
    const repo = repoRoutes({ pulls: [prOf(9, { merged: true, body: 'x', base: 'main' })] });
    const board = await boardCtx({ tracker: 'provider: agentask', repo });
    const { tasks } = await rfcWithTasks(board, 'One');
    board.fake.addSession('sess-1');
    board.ctx.env.AGENTOP_MANAGED_ID = 'sess-1';
    const result = await finish(board, tasks[0]);
    expect(result.code).toBe(0);
    expect(writes(board)).toEqual([]);
    expect(board.calls.filter((call) => /issues\//.test(call.path))).toEqual([]);
  });

  it('a mirrored task with no number recorded says so and points to reconcile', async () => {
    const { board, tasks } = await scene('x');
    const file = join(board.ctx.root, 'docs', 'rfcs', 'my-rfc', 'index.json');
    const index = JSON.parse(readFileSync(file, 'utf8'));
    delete index.tasks.find((task) => task.ref === tasks[0]).issue;
    writeFileSync(file, JSON.stringify(index));
    const result = await finish(board, tasks[0]);
    expect(result.code).toBe(0);
    expect(result.out.split('\n').at(-1)).toMatch(/issue is not recorded.*reconcile/);
  });
});

describe('finish with the board down (A6)', () => {
  it('queues, leaves the issue alone, and the replay makes no call to GitHub', async () => {
    const { board, repo, rfc, tasks } = await carrying();
    const written = writes(board).length;
    await board.fake.stop();
    const result = await finish(board, tasks[0]);
    expect([result.code, result.out.startsWith('queued'), writes(board).length]).toEqual([0, true, written]);
    await board.fake.restart();
    const before = board.calls.length;
    const { report } = await agentaskAdapter(board.ctx).replay();
    expect(report.length).toBeGreaterThan(0);
    expect(piece(board, tasks[0]).status).toBe('done');
    expect(board.calls.length).toBe(before);
    expect(repo.issues[1].state).toBe('open');
    const reconciled = await board.run('reconcile', rfc);
    expect([reconciled.code, repo.issues[1].state, repo.issues[1].state_reason]).toEqual([0, 'closed', 'completed']);
    expect(reconciled.out).toContain('#2');
  });
});
