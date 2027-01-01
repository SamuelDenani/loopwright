import { describe, it, expect } from 'vitest';
import { send } from '../support/fake-board.mjs';
import { boardCtx, rfcWithTasks, piece, posts } from './board-ctx.mjs';
import { prOf, serve } from './fake-pulls.mjs';

const trailer = (ref) => `Why\n\nLoopwright-Task: agentask:${ref}`;
const status = (board, ref, to) => { piece(board, ref).status = to; };

// An RFC with four tasks, a session to file, and the pulls that `build` makes from the refs.
async function scene(build) {
  const board = await boardCtx();
  const made = await rfcWithTasks(board, 'One', 'Two', 'Three', 'Four');
  board.fake.addSession('sess-1');
  board.ctx.env.AGENTOP_MANAGED_ID = 'sess-1';
  const calls = serve(board, build(made));
  return { board, calls, ...made };
}
const reconcile = (board, rfc) => board.run('reconcile', rfc);

describe('reconcile on the board (A5)', () => {
  const four = ({ tasks }) => [
    prOf(11, { merged: true, base: 'feat/x', body: trailer(tasks[0]) }),
    prOf(12, { open: true, body: trailer(tasks[1]) }),
    prOf(13, { merged: true, body: trailer(tasks[3]) }),
  ];
  const arrange = async () => {
    const made = await scene(four);
    status(made.board, made.tasks[1], 'done');
    status(made.board, made.tasks[2], 'in_review');
    status(made.board, made.tasks[3], 'done');
    return made;
  };

  it('finishes the piece whose PR merged, prints a piece that is done with its PR open and one in review with no PR, and does not mention the one in order', async () => {
    const { board, tasks } = await arrange();
    const result = await reconcile(board, board.fake.book.cards[0].card.id);
    expect(result.code).toBe(0);
    const lines = result.out.split('\n');
    expect(lines.filter((line) => line.startsWith(`${tasks[0]}:`))).toEqual([expect.stringMatching(/finished.*PR #11/)]);
    expect(lines.filter((line) => line.startsWith(`${tasks[1]}:`))).toEqual([expect.stringMatching(/done.*PR #12 is still open/)]);
    expect(lines.filter((line) => line.startsWith(`${tasks[2]}:`))).toEqual([expect.stringMatching(/in_review.*no open or merged PR/)]);
    expect(result.out).not.toContain(tasks[3]);
    expect(result.out).not.toContain('#13');
    expect(tasks.map((task) => piece(board, task).status)).toEqual(['done', 'done', 'in_review', 'done']);
  });

  it('a second run finishes nothing again and writes nothing, and says the same about what is left', async () => {
    const { board, tasks } = await arrange();
    const rfc = board.fake.book.cards[0].card.id;
    await reconcile(board, rfc);
    const before = posts(board).length;
    const again = await reconcile(board, rfc);
    expect([again.code, posts(board).length, again.out.includes('finished'), again.out.includes(tasks[1]), again.out.includes(tasks[2])]).toEqual([0, before, false, true, true]);
  });

  it('with nothing to say prints one line, and writes nothing', async () => {
    const { board, tasks } = await scene(({ tasks: [one] }) => [prOf(11, { merged: true, body: trailer(one) })]);
    status(board, tasks[0], 'done');
    const before = posts(board).length;
    const result = await reconcile(board, board.fake.book.cards[0].card.id);
    expect([result.code, result.out, posts(board).length]).toEqual([0, `${board.fake.book.cards[0].card.id}: the tracker and the PRs agree`, before]);
  });
});

describe('reconcile and the PRs that do not count (A7)', () => {
  it.each([
    ['a fork', { fork: true }],
    ['a PR that has lost its fork', { fork: 'gone' }],
  ])('ignores %s, even when it merged and carries the trailer', async (_name, extra) => {
    const { board, tasks } = await scene(({ tasks: [one] }) => [prOf(11, { merged: true, body: trailer(one), ...extra })]);
    const before = posts(board).length;
    const result = await reconcile(board, board.fake.book.cards[0].card.id);
    expect([result.out.endsWith('agree'), posts(board).length, piece(board, tasks[0]).status]).toEqual([true, before, 'todo']);
  });

  it('finishes a task once when its trailer is twice in one body, and once from two PRs of one task', async () => {
    const { board, tasks, calls } = await scene(({ tasks: [one] }) => [prOf(11, { merged: true, body: `${trailer(one)}\nLoopwright-Task: agentask:${one}` })]);
    const result = await reconcile(board, board.fake.book.cards[0].card.id);
    expect([result.code, result.out.match(/finished/g).length, piece(board, tasks[0]).status, calls.filter((call) => call.path === 'pulls/11').length]).toEqual([0, 1, 'done', 1]);
    expect(board.fake.book.filings.length).toBe(1);
  });

  it('does not take prose that mentions a trailer, and prints a task whose PRs are merged and open together', async () => {
    const { board, tasks } = await scene(({ tasks: [one, two] }) => [
      prOf(11, { merged: true, body: `We have Loopwright-Task: agentask:${one} in mind` }),
      prOf(12, { merged: true, body: trailer(two) }), prOf(13, { open: true, body: trailer(two) }),
    ]);
    const result = await reconcile(board, board.fake.book.cards[0].card.id);
    expect(result.out.split('\n')).toEqual([expect.stringContaining(`${tasks[1]}: PR #12 is merged and PR #13 is still open`)]);
    expect([piece(board, tasks[0]).status, piece(board, tasks[1]).status]).toEqual(['todo', 'todo']);
  });
});

describe('reconcile and a task that the board refuses', () => {
  it('prints the refusal, goes on with the others, and ends with exit 1', async () => {
    const { board, tasks, rfc } = await scene(({ tasks: [one, two] }) => [prOf(11, { merged: true, body: trailer(one) }), prOf(12, { merged: true, body: trailer(two) })]);
    board.ctx.env = {};
    await send(board.fake, 'POST', `/api/tasks/${rfc}/sessions`, { sessionId: 'sess-1', subtaskId: tasks[1] });
    const result = await reconcile(board, rfc);
    expect(result.code).toBe(1);
    expect(result.out).toMatch(new RegExp(`${tasks[0]}: not finished.*no session`, 'i'));
    expect(result.out).toContain(`${tasks[1]}: finished`);
    expect([piece(board, tasks[0]).status, piece(board, tasks[1]).status]).toEqual(['todo', 'done']);
  });
});

describe('reconcile and the landing piece', () => {
  const landed = async (base) => {
    const made = await scene(({ rfc }) => [prOf(11, { merged: true, base, body: trailer(rfc) })]);
    made.tasks.forEach((task) => status(made.board, task, 'done'));
    return { ...made, result: await reconcile(made.board, made.rfc) };
  };

  it('finishes it when the PR of the card merged into the default branch', async () => {
    const { board, landing, result } = await landed('main');
    expect([result.code, piece(board, landing).status, result.out.includes(`${landing}: finished`)]).toEqual([0, 'done', true]);
  });

  it('prints it, and leaves it alone, when the PR merged into another branch', async () => {
    const { board, landing, result } = await landed('feat/x');
    expect([result.code, piece(board, landing).status]).toEqual([0, 'todo']);
    expect(result.out).toMatch(new RegExp(`${landing}: PR #11 merged into feat/x, but an RFC lands only when its PR reaches main`));
  });
});
