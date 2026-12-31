import { describe, it, expect } from 'vitest';
import { boardCtx, makeRfc, addTask } from './board-ctx.mjs';

const show = async (board, ref) => {
  const result = await board.run('show', ref);
  expect(result.code, result.out).toBe(0);
  return JSON.parse(result.out);
};

async function twoTasks(board) {
  const rfc = await makeRfc(board);
  const first = (await addTask(board, rfc, 'First', '--label', 'ops')).out.split('\n')[0];
  const second = (await addTask(board, rfc, 'Second', '--blocked-by', first)).out.split('\n')[0];
  return { rfc, first, second };
}

describe('show on the board', () => {
  it('shows a card in the contract shape, with the landing piece marked among its tasks', async () => {
    const board = await boardCtx();
    const { rfc, first, second } = await twoTasks(board);
    board.fake.book.cards[0].pieces[1].status = 'in_review';
    const landing = board.fake.book.cards[0].pieces[0].id;
    expect(await show(board, rfc)).toEqual({
      ref: rfc, tracker: 'agentask', kind: 'rfc', title: 'o/r: My RFC', state: 'open', url: `${board.fake.url}/tasks/${rfc}`,
      labels: ['rfc'], parent: null, blockedBy: [],
      tasks: [
        { ref: landing, title: 'Land on main', state: 'open', blockedBy: [{ ref: first, state: 'in_review' }, { ref: second, state: 'open' }], landing: true },
        { ref: first, title: 'First', state: 'in_review', blockedBy: [] },
        { ref: second, title: 'Second', state: 'open', blockedBy: [{ ref: first, state: 'in_review' }] },
      ],
    });
  });

  it('shows a piece with its card as parent, its labels from the index and its blockers', async () => {
    const board = await boardCtx();
    const { rfc, first, second } = await twoTasks(board);
    expect(await show(board, first)).toMatchObject({ ref: first, kind: 'task', title: 'First', labels: ['ops'], parent: { ref: rfc, title: 'o/r: My RFC' }, tasks: [], blockedBy: [] });
    expect((await show(board, second)).blockedBy).toEqual([{ ref: first, state: 'open' }]);
  });

});

describe('show on the board, other states', () => {
  it('reads a status a person added as other, with its label, and a card with no label as no kind', async () => {
    const board = await boardCtx();
    const { rfc, first } = await twoTasks(board);
    board.fake.book.statuses.push({ id: 'qa', label: 'In QA', order: 9 });
    board.fake.book.cards[0].pieces.find((piece) => piece.id === first).status = 'qa';
    board.fake.book.cards[0].card.labels = [];
    expect(await show(board, first)).toMatchObject({ state: 'other', status: 'In QA' });
    expect(await show(board, rfc)).toMatchObject({ kind: null, tasks: expect.arrayContaining([expect.objectContaining({ ref: first, state: 'other', status: 'In QA' })]) });
  });

  it('shows a card with no tasks as an empty list, and keeps the board-side states as they are', async () => {
    const board = await boardCtx();
    const rfc = await makeRfc(board);
    expect((await show(board, rfc)).tasks).toEqual([]);
    for (const status of ['backlog', 'blocked', 'abandoned', 'done']) {
      board.fake.book.cards[0].card.status = status;
      expect((await show(board, rfc)).state).toBe(status === 'backlog' ? 'open' : status);
    }
  });

  it('copes with answers that carry less than the fake does', async () => {
    const board = await boardCtx();
    const { rfc, first } = await twoTasks(board);
    const [entry] = board.fake.book.cards;
    const landing = entry.pieces[0];
    delete entry.card.labels;
    for (const piece of entry.pieces) delete piece.blockedBy;
    entry.pieces.find((piece) => piece.id === first).status = 'unlisted';
    entry.pieces[2].blockedBy = ['s-gone', first];
    const card = await show(board, rfc);
    expect([card.kind, card.labels]).toEqual([null, []]);
    expect(card.tasks.map((task) => task.blockedBy.length)).toEqual([0, 0, 1]);
    expect(card.tasks[1]).toMatchObject({ state: 'other', status: 'unlisted' });
    expect(await show(board, landing.id)).toMatchObject({ labels: [], landing: true, kind: 'task' });
  });

  it('refuses a piece the board no longer has on the card, with code 1', async () => {
    const board = await boardCtx();
    const { rfc, first } = await twoTasks(board);
    board.fake.book.cards[0].pieces = [];
    const result = await board.run('show', first);
    expect([result.code, result.out.includes(rfc)]).toEqual([1, true]);
  });
});

describe('comment on the board', () => {
  it('comments on a card, and on a piece through the card that holds it, as loopwright', async () => {
    const board = await boardCtx();
    const { rfc, first } = await twoTasks(board);
    expect((await board.run('comment', rfc, '--body-file', board.file('on card'))).out).toBe(`commented on ${rfc}`);
    await board.run('comment', first, '--body-file', board.file('on piece'));
    expect(board.fake.book.cards[0].comments).toMatchObject([
      { author: 'loopwright', body: 'on card', subtaskId: null },
      { author: 'loopwright', body: 'on piece', subtaskId: first },
    ]);
  });

  it('refuses a piece that no folder holds, with the advice to check out the branch', async () => {
    const board = await boardCtx();
    const result = await board.run('comment', 's-000042', '--body-file', board.file('hi'));
    expect([result.code, /branch/.test(result.out)]).toEqual([1, true]);
  });
});
