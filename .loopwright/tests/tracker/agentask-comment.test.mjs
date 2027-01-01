import { describe, it, expect } from 'vitest';
import { send } from '../support/fake-board.mjs';
import { boardCtx, makeRfc, addTask } from './board-ctx.mjs';

const comment = (board, ref, text, ...more) => board.run('comment', ref, '--body-file', board.file(text), ...more);
const posts = (board) => board.fake.requests.filter((request) => request.method === 'POST').length;

async function rfcWithTask(board) {
  const rfc = await makeRfc(board);
  const task = (await addTask(board, rfc, 'First')).out.split('\n')[0];
  return { rfc, task };
}

describe('comment on the board', () => {
  it('prints the id of the comment, then the address of the card, on a card and on a piece, as loopwright', async () => {
    const board = await boardCtx();
    const { rfc, task } = await rfcWithTask(board);
    const [onCard, onPiece] = [await comment(board, rfc, 'on card'), await comment(board, task, 'on piece')];
    const [first, second] = board.fake.book.cards[0].comments;
    expect(onCard).toEqual({ code: 0, out: `${first.id}\n${board.fake.url}/tasks/${rfc}` });
    expect(onPiece).toEqual({ code: 0, out: `${second.id}\n${board.fake.url}/tasks/${rfc}` });
    expect([first, second]).toMatchObject([{ author: 'loopwright', body: 'on card' }, { author: 'loopwright', body: 'on piece', subtaskId: task }]);
  });

  it('refuses a piece that no folder holds, with the advice to check out the branch', async () => {
    const board = await boardCtx();
    const result = await comment(board, 's-000042', 'hi');
    expect([result.code, /branch/.test(result.out)]).toEqual([1, true]);
  });
});

describe('comment --replace on the board', () => {
  it('edits the comment in place, on a card and on a piece, and prints the same id', async () => {
    const board = await boardCtx();
    const { rfc, task } = await rfcWithTask(board);
    const onCard = (await comment(board, rfc, 'one')).out.split('\n')[0];
    const onPiece = (await comment(board, task, 'two')).out.split('\n')[0];
    const edited = await comment(board, rfc, 'one, edited', '--replace', onCard);
    await comment(board, task, 'two, edited', '--replace', onPiece);
    expect(edited.out).toBe(`${onCard}\n${board.fake.url}/tasks/${rfc}`);
    expect(board.fake.book.cards[0].comments.map((c) => c.body)).toEqual(['one, edited', 'two, edited']);
  });

  it('refuses a comment that somebody else wrote on the same card, says who, and leaves it as it was', async () => {
    const board = await boardCtx();
    const rfc = await makeRfc(board);
    const theirs = await send(board.fake, 'POST', `/api/tasks/${rfc}/comments`, { author: 'bob', body: 'their words' });
    const before = posts(board);
    const result = await comment(board, rfc, 'my words', '--replace', theirs.body.id);
    expect([result.code, /bob/.test(result.out), /loopwright/.test(result.out)]).toEqual([1, true, true]);
    expect(posts(board)).toBe(before);
    expect(board.fake.book.cards[0].comments[0].body).toBe('their words');
  });

  it.each([
    ['an id that is not on the card', () => 'c-nope', 'ref'],
    ['the id of a comment of a piece, for the card', (ids) => ids.piece, 'rfc'],
    ['the id of a comment of the card, for a piece', (ids) => ids.card, 'task'],
    ['the id of a comment of another piece, for a piece', (ids) => ids.other, 'task'],
  ])('refuses %s with code 1 and writes nothing', async (_name, pick, target) => {
    const board = await boardCtx();
    const { rfc, task } = await rfcWithTask(board);
    const other = (await addTask(board, rfc, 'Second')).out.split('\n')[0];
    const id = async (ref, text) => (await comment(board, ref, text)).out.split('\n')[0];
    const ids = { card: await id(rfc, 'a'), piece: await id(task, 'b'), other: await id(other, 'c') };
    const before = [posts(board), board.fake.book.cards[0].comments.map((c) => c.body)];
    const result = await comment(board, target === 'task' ? task : rfc, 'new text', '--replace', pick(ids));
    expect(result.code).toBe(1);
    expect(result.out).toMatch(/not .*comment|belongs/i);
    expect([posts(board), board.fake.book.cards[0].comments.map((c) => c.body)]).toEqual(before);
  });
});
