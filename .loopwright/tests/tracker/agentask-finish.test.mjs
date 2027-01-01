import { describe, it, expect } from 'vitest';
import { send } from '../support/fake-board.mjs';
import { boardCtx, rfcWithTasks, piece, posts } from './board-ctx.mjs';
import { ok } from './fake-gh.mjs';

const UUID = '3f2b8c1e-9d4a-4e7b-8a61-0c5d2f9e7b34';
const pull = (merged, base = 'main') => ok({ number: 9, merged, base: { ref: base }, html_url: 'https://github.com/o/r/pull/9' });
const withPull = (merged, base) => boardCtx({ gh: { 'GET pulls/9': pull(merged, base) } });
const finish = (board, ref, ...more) => board.run('finish', ref, '--pr', '9', ...more);
const filings = (board) => board.fake.book.filings;
const sessionPosts = (board) => posts(board).filter((request) => request.path.endsWith('/sessions'));

describe('finish a task on the board (A5)', () => {
  it('with the PR open, refuses and sends the board nothing at all, not even a read', async () => {
    const board = await withPull(false);
    const { tasks } = await rfcWithTasks(board, 'One');
    const before = board.fake.requests.length;
    const result = await finish(board, tasks[0]);
    expect([result.code, /not merged/i.test(result.out), board.fake.requests.length]).toEqual([1, true, before]);
  });

  it('with it merged files the session of the environment when the piece has none, then closes the piece', async () => {
    const board = await withPull(true, 'feat/x');
    const { rfc, tasks } = await rfcWithTasks(board, 'One');
    board.fake.addSession('sess-1');
    board.ctx.env.AGENTOP_MANAGED_ID = 'sess-1';
    const result = await finish(board, tasks[0]);
    expect(result.code).toBe(0);
    expect(result.out).toContain(`${board.fake.url}/tasks/${rfc}`);
    expect([piece(board, tasks[0]).status, filings(board)]).toMatchObject(['done', [{ id: 'sess-1', subtaskId: tasks[0] }]]);
  });

  it('with a session filed already, files nothing more and closes the piece', async () => {
    const board = await withPull(true);
    const { rfc, tasks } = await rfcWithTasks(board, 'One');
    board.fake.addSession('theirs');
    board.fake.addSession('mine');
    board.ctx.env.AGENTOP_MANAGED_ID = 'mine';
    await send(board.fake, 'POST', `/api/tasks/${rfc}/sessions`, { sessionId: 'theirs', subtaskId: tasks[0] });
    expect((await finish(board, tasks[0])).code).toBe(0);
    expect([piece(board, tasks[0]).status, filings(board).map((f) => f.id), sessionPosts(board).length]).toEqual(['done', ['theirs'], 1]);
  });

});

describe('the session that finish files', () => {
  it.each([
    ['--session that is not a UUID is a session id, and wins over the environment', ['--session', 'flag-1'], { AGENTOP_MANAGED_ID: 'env-1' }, 'flag-1'],
    ['--session shaped like a UUID is a conversation', ['--session', UUID], { AGENTOP_MANAGED_ID: 'env-1' }, `hist:${UUID}`],
    ['AGENTOP_MANAGED_ID comes before CLAUDE_CODE_SESSION_ID', [], { AGENTOP_MANAGED_ID: 'env-1', CLAUDE_CODE_SESSION_ID: UUID }, 'env-1'],
    ['CLAUDE_CODE_SESSION_ID is a conversation', [], { CLAUDE_CODE_SESSION_ID: UUID }, `hist:${UUID}`],
  ])('the %s', async (_name, flags, env, filed) => {
    const board = await withPull(true);
    const { tasks } = await rfcWithTasks(board, 'One');
    ['flag-1', 'env-1'].forEach((id) => board.fake.addSession(id));
    board.fake.addConversation(UUID);
    Object.assign(board.ctx.env, env);
    expect((await finish(board, tasks[0], ...flags)).code).toBe(0);
    expect(filings(board).map((f) => f.id)).toEqual([filed]);
  });

  it('files the session of a conversation that is live in the fleet, once more with the session id the board gave', async () => {
    const board = await withPull(true);
    const { tasks } = await rfcWithTasks(board, 'One');
    board.fake.addSession('sess-1', UUID);
    board.ctx.env.CLAUDE_CODE_SESSION_ID = UUID;
    expect((await finish(board, tasks[0])).code).toBe(0);
    expect(filings(board)).toMatchObject([{ id: 'sess-1', subtaskId: tasks[0] }]);
    expect(sessionPosts(board).map((request) => request.body)).toEqual([{ conversationId: UUID, subtaskId: tasks[0] }, { sessionId: 'sess-1', subtaskId: tasks[0] }]);
  });

});

describe('finish without a session to file', () => {
  it('with no session at all goes on, and the refusal of the board is reported with the note that the merge stands', async () => {
    const board = await withPull(true);
    const { tasks } = await rfcWithTasks(board, 'One');
    const result = await finish(board, tasks[0]);
    expect([result.code, /no session/i.test(result.out), /the merge stands/i.test(result.out), piece(board, tasks[0]).status]).toEqual([1, true, true, 'todo']);
    expect(sessionPosts(board)).toEqual([]);
  });
});

describe('a second run of finish', () => {
  it('on a piece that is done writes nothing and says so', async () => {
    const board = await withPull(true);
    const { tasks } = await rfcWithTasks(board, 'One');
    board.fake.addSession('sess-1');
    board.ctx.env.AGENTOP_MANAGED_ID = 'sess-1';
    await finish(board, tasks[0]);
    const before = posts(board).length;
    const again = await finish(board, tasks[0]);
    expect([again.code, again.out, posts(board).length]).toEqual([0, `${tasks[0]} is already done, nothing to do`, before]);
  });

  it('after a lost answer on the filing, the change is queued, and the second run replays it, files nothing twice and closes the piece', async () => {
    const board = await withPull(true);
    const { tasks } = await rfcWithTasks(board, 'One');
    board.fake.addSession('sess-1');
    board.ctx.env.AGENTOP_MANAGED_ID = 'sess-1';
    board.fake.dropNext();
    const lost = await finish(board, tasks[0]);
    expect([lost.code, lost.out.startsWith(`queued: finish ${tasks[0]}`)]).toEqual([0, true]);
    expect((await finish(board, tasks[0])).code).toBe(0);
    expect([filings(board).length, sessionPosts(board).length, piece(board, tasks[0]).status]).toEqual([1, 1, 'done']);
  });
});

describe('finish and the status a person gave the piece', () => {
  const setUp = async (status) => {
    const board = await withPull(true);
    const { tasks } = await rfcWithTasks(board, 'One');
    board.fake.addSession('sess-1');
    board.ctx.env.AGENTOP_MANAGED_ID = 'sess-1';
    board.fake.book.statuses.push({ id: 'abandoned', label: 'abandoned' });
    piece(board, tasks[0]).status = status;
    return { board, task: tasks[0] };
  };

  it('refuses a piece that a person abandoned, writes nothing, and says the merge stands', async () => {
    const { board, task } = await setUp('abandoned');
    const before = posts(board).length;
    const result = await finish(board, task);
    expect([result.code, posts(board).length, piece(board, task).status]).toEqual([1, before, 'abandoned']);
    expect(result.out).toMatch(/abandoned.*reopen it there first/i);
    expect(result.out).toMatch(/the merge stands/i);
  });

  it('closes a piece with a status that a person added: the merge is the proof', async () => {
    const { board, task } = await setUp('waiting_review');
    expect((await finish(board, task)).code).toBe(0);
    expect(piece(board, task).status).toBe('done');
  });
});

describe('finish that takes a session from another piece', () => {
  it('says so on a line of its own', async () => {
    const board = await withPull(true);
    const { rfc, tasks } = await rfcWithTasks(board, 'One', 'Two');
    board.fake.addSession('sess-1');
    board.ctx.env.AGENTOP_MANAGED_ID = 'sess-1';
    await send(board.fake, 'POST', `/api/tasks/${rfc}/sessions`, { sessionId: 'sess-1', subtaskId: tasks[1] });
    const result = await finish(board, tasks[0]);
    expect(result.code).toBe(0);
    expect(result.out.split('\n')).toContain(`The session was moved here from ${rfc} (${tasks[1]}).`);
  });
});
