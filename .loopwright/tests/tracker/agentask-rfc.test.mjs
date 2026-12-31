import { describe, it, expect } from 'vitest';
import { boardCtx } from './board-ctx.mjs';

const create = (board, title = 'My RFC') => board.run('create-rfc', '--title', title, '--body-file', board.file('The idea'));

describe('create-rfc on the board (A2, A5)', () => {
  it('creates a card titled with the repository, labels it rfc, and prints its ref then its address', async () => {
    const board = await boardCtx();
    const { code, out } = await create(board);
    const [card] = board.fake.book.cards;
    expect(code).toBe(0);
    expect(out).toBe(`${card.card.id}\n${board.fake.url}/tasks/${card.card.id}`);
    expect(card.card).toMatchObject({ title: 'o/r: My RFC', detail: 'The idea', labels: ['rfc'] });
  });

  it('A2: refuses a title the board already has, and leaves the old card as it was', async () => {
    const board = await boardCtx();
    const old = board.fake.addCard({ title: 'o/r: My RFC', detail: 'somebody else', createdAt: '2025-12-31T00:00:00.000Z' });
    const result = await create(board);
    expect([result.code, result.out.includes(old.card.id)]).toEqual([1, true]);
    expect(old.card).toMatchObject({ detail: 'somebody else', labels: [] });
    expect(board.fake.requests.filter((r) => r.method === 'POST')).toEqual([]);
  });

  it('A5: after a lost answer the next run refuses, and names the card and how to continue from it', async () => {
    const board = await boardCtx();
    board.fake.dropNext();
    expect((await create(board)).code).toBe(3);
    const again = await create(board);
    const { id } = board.fake.book.cards[0].card;
    expect(board.fake.book.cards).toHaveLength(1);
    expect(again.code).toBe(1);
    expect(again.out).toContain(`tracker write ${id}`);
  });

  it('names the card when it was created but could not be labelled', async () => {
    const board = await boardCtx();
    let posts = 0;
    board.ctx.fetch = async (...args) => {
      if (args[1].method === 'POST' && ++posts === 2) throw new TypeError('fetch failed', { cause: { code: 'ECONNREFUSED' } });
      return fetch(...args);
    };
    const result = await create(board);
    expect([result.code, result.out.includes(board.fake.book.cards[0].card.id), /Do not create it again/.test(result.out)]).toEqual([3, true, true]);
  });

});

describe('create-rfc on the board, when it goes wrong', () => {
  it('reports a 404 on the write itself as the board not knowing the card, whatever the first argument was', async () => {
    const board = await boardCtx();
    const json = { status: 404, headers: { 'content-type': 'application/json' } };
    board.ctx.fetch = async (url, init) => (init.method === 'POST' ? new Response('{"error":"no_such_task"}', json) : fetch(url, init));
    const result = await create(board);
    expect([result.code, /wrong machine/.test(result.out)]).toEqual([1, true]);
  });

  it('stops on a refusal of the board that is not "no such card" when it looks for the title', async () => {
    const board = await boardCtx();
    const real = board.ctx.fetch;
    const busy = () => new Response('{"error":"busy"}', { status: 422, headers: { 'content-type': 'application/json' } });
    board.ctx.fetch = async (url, init) => (url.includes('/api/tasks/o%2Fr') ? busy() : real(url, init));
    const result = await create(board);
    expect([result.code, /busy/.test(result.out)]).toEqual([1, true]);
  });

  it('asks the version first, and a board outside the range gets nothing written', async () => {
    const board = await boardCtx({ version: '2.272.0' });
    const result = await create(board);
    expect([result.code, /older/.test(result.out), board.fake.requests.map((r) => r.method)]).toEqual([2, true, ['GET']]);
  });

});

describe('create-rfc on the board, races and lost answers', () => {
  it('refuses when somebody took the title between the look and the write, leaving their card alone', async () => {
    const board = await boardCtx();
    const real = board.ctx.fetch;
    board.ctx.fetch = async (url, init) => {
      if (init.method === 'POST') board.fake.addCard({ title: 'o/r: My RFC', detail: 'theirs' });
      return real(url, init);
    };
    const result = await create(board);
    const [theirs] = board.fake.book.cards;
    expect([result.code, result.out.includes(theirs.card.id), theirs.card.detail, theirs.card.labels]).toEqual([1, true, 'theirs', []]);
  });

  it('trims the title, as the board does, and a lost answer is then found again by it', async () => {
    const board = await boardCtx();
    board.fake.dropNext();
    expect((await create(board, '  My RFC  ')).code).toBe(3);
    const again = await create(board, '  My RFC  ');
    expect([again.code, board.fake.book.cards.map((e) => e.card.title)]).toEqual([1, ['o/r: My RFC']]);
  });

});

describe('create-rfc on the board, answers it cannot trust', () => {
  it('says a write that got no answer may have gone through, and never sends the user to GitHub', async () => {
    const board = await boardCtx();
    board.fake.dropNext();
    const result = await create(board);
    expect(result.code).toBe(3);
    expect(result.out).toMatch(/may have gone through.*same command again/s);
    expect(result.out).not.toMatch(/github/i);
  });

  it('stops on an id that the board answers with the wrong shape', async () => {
    const board = await boardCtx();
    const real = board.ctx.fetch;
    board.ctx.fetch = async (url, init) => {
      const res = await real(url, init);
      if (init.method !== 'POST') return res;
      const json = await res.json();
      return new Response(JSON.stringify({ task: { ...json.task, id: 't-1\nrm -rf' } }), { status: 200 });
    };
    const result = await create(board);
    expect([result.code, /shape/.test(result.out), result.out.includes('rm -rf')]).toEqual([3, true, false]);
  });

  it('needs an origin remote to name the card', async () => {
    const board = await boardCtx({ remote: null });
    const result = await create(board);
    expect([result.code, /origin/.test(result.out)]).toEqual([2, true]);
    expect(board.fake.requests.filter((r) => r.method === 'POST')).toEqual([]);
  });
});
