import { describe, it, expect } from 'vitest';
import { boardCtx, rfcWithTasks, piece } from './board-ctx.mjs';
import { ok } from './fake-gh.mjs';

const pullWith = (body, base = 'main') => ok({ number: 9, merged: true, base: { ref: base }, html_url: 'https://github.com/o/r/pull/9', body });
const setUp = async (body, base) => {
  const board = await boardCtx({ gh: { 'GET pulls/9': pullWith(body, base) } });
  const made = await rfcWithTasks(board, 'One', 'Two');
  board.fake.addSession('sess-1');
  board.ctx.env.AGENTOP_MANAGED_ID = 'sess-1';
  return { board, ...made };
};
const finish = (board, ref) => board.run('finish', ref, '--pr', '9');

describe('finish and the trailers of the PR', () => {
  it("with the trailers of other tasks and none of this one: exit 1, names them, writes nothing, not even a read", async () => {
    const { board, tasks } = await setUp(['Why', `Loopwright-Task: agentask:${'s-0000ff'}`, 'Loopwright-Task: agentask:s-0000fe'].join('\n'));
    const seen = board.fake.requests.length;
    const result = await finish(board, tasks[0]);
    expect([result.code, board.fake.requests.length, piece(board, tasks[0]).status]).toEqual([1, seen, 'todo']);
    expect(result.out).toContain('s-0000ff');
    expect(result.out).toContain('s-0000fe');
    expect(result.out).toMatch(/PR #9.*not this task|none of them is/i);
    expect(result.out).toMatch(/check --pr/i);
    expect(result.out).toContain(`add the line \`Loopwright-Task: agentask:${tasks[0]}\` to the body of the PR`);
  });

  it.each([
    ['its own trailer, among others', (tasks) => `Loopwright-Task: agentask:s-0000ff\nLoopwright-Task: agentask:${tasks[0]}`],
    ['no trailer at all', () => 'Just a description'],
    ['no body', () => undefined],
    ['a trailer of GitHub, which is not Loopwright\'s', () => 'Closes #4'],
    ['a trailer of another task only in prose', () => 'Not the same as Loopwright-Task: agentask:s-0000ff'],
  ])('with %s: closes the task as before', async (_name, body) => {
    const board = await boardCtx();
    const { tasks } = await rfcWithTasks(board, 'One', 'Two');
    board.ctx.exec = ((exec) => (file, args, options) => (file === 'gh' && args[1].endsWith('pulls/9') ? pullWith(body(tasks)) : exec(file, args, options)))(board.ctx.exec);
    board.fake.addSession('sess-1');
    board.ctx.env.AGENTOP_MANAGED_ID = 'sess-1';
    expect([(await finish(board, tasks[0])).code, piece(board, tasks[0]).status]).toEqual([0, 'done']);
  });
});

describe('finish of a card and the trailers of the PR', () => {
  // The landing piece waits for every task, so the tasks are done first.
  const landed = async (body) => {
    const made = await setUp(body);
    made.tasks.forEach((task) => { piece(made.board, task).status = 'done'; });
    return { ...made, result: await finish(made.board, made.rfc) };
  };

  it.each([['the card', (made) => made.rfc], ['the landing piece', (made) => made.landing]])('for a card, the landing piece, takes the trailer of %s', async (_name, own) => {
    const probe = await setUp('x');
    const { board, rfc, landing, result } = await landed(`Loopwright-Task: agentask:${own({ rfc: probe.rfc, landing: probe.landing })}`);
    expect([result.code, piece(board, landing).status, rfc]).toEqual([0, 'done', probe.rfc]);
  });

  it('for a card, refuses the trailer of a task', async () => {
    const { board, landing, tasks, result } = await landed('Loopwright-Task: agentask:s-0000ff');
    expect([result.code, piece(board, landing).status, result.out.includes('s-0000ff'), tasks.length]).toEqual([1, 'todo', true, 2]);
  });

  it('with the board down queues nothing when the trailers do not fit', async () => {
    const { board, tasks } = await setUp('Loopwright-Task: agentask:s-0000ff');
    await board.fake.stop();
    expect((await finish(board, tasks[0])).code).toBe(1);
    expect((await board.run('comment', tasks[0], '--body-file', board.file('x'))).out).toMatch(/^queued/);
  });
});
