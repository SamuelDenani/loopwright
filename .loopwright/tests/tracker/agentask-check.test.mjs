import { describe, it, expect } from 'vitest';
import { boardCtx, makeRfc } from './board-ctx.mjs';

describe('tracker check against the board (A1)', () => {
  it.each([
    ['in range', '2.275.0', 0, /Agentistics 2\.275\.0/],
    ['at the oldest supported', '2.273.0', 0, /2\.273\.0/],
    ['one too old', '2.272.9', 2, /older.*2\.273\.0/s],
    ['a major ahead', '3.0.0', 2, /newer.*3\.0\.0/s],
  ])('a board %s (%s) gives code %i', async (_name, version, code, message) => {
    const board = await boardCtx({ version });
    const result = await board.run('check', '--tracker', 'agentask');
    expect(result.code).toBe(code);
    expect(result.out).toMatch(message);
  });

  it('a board that answers HTML, and one that is down, are code 3 with their own words', async () => {
    const board = await boardCtx();
    board.fake.mode = 'html';
    const html = await board.run('check', '--tracker', 'agentask');
    expect([html.code, /not JSON/.test(html.out)]).toEqual([3, true]);
    board.fake.mode = 'json';
    await board.fake.stop();
    const down = await board.run('check', '--tracker', 'agentask');
    expect([down.code, /refused/.test(down.out), down.out.includes(board.fake.url)]).toEqual([3, true, true]);
  });

  it('a board without a status the loop uses is code 2 naming it', async () => {
    const board = await boardCtx();
    board.fake.book.statuses = board.fake.book.statuses.filter((status) => status.id !== 'in_review');
    const result = await board.run('check', '--tracker', 'agentask');
    expect([result.code, /"in_review"/.test(result.out)]).toEqual([2, true]);
  });
});

describe('tracker check against something that is not the board', () => {
  const answered = (status, body) => async () => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  it.each([[404, { error: 'not_found' }], [401, { error: 'login' }], [403, { message: 'no' }], [400, { ok: false }]])(
    'a %i from the version route is code 3, "not an Agentistics board", with the address',
    async (status, body) => {
      const board = await boardCtx();
      board.ctx.fetch = answered(status, body);
      const result = await board.run('check', '--tracker', 'agentask');
      expect(result.code).toBe(3);
      expect(result.out).toContain('not an Agentistics board that Loopwright can use');
      expect(result.out).toContain(board.fake.url);
      expect(result.out).not.toMatch(/not on the board|wrong machine/);
    },
  );

  it('a refusal from the statuses route is the same', async () => {
    const board = await boardCtx();
    const real = board.ctx.fetch;
    board.ctx.fetch = (url, init) => (url.endsWith('/statuses') ? answered(404, { error: 'not_found' })() : real(url, init));
    const result = await board.run('check', '--tracker', 'agentask');
    expect([result.code, /not an Agentistics board/.test(result.out)]).toEqual([3, true]);
  });
});

describe('tracker with the board down or on another machine (A6, A7)', () => {
  it('A6: text of a piece comes from the repo while show stops with 3', async () => {
    const board = await boardCtx();
    const rfc = await makeRfc(board);
    await board.run('add-task', rfc, '--title', 'First', '--body-file', board.file('Text of first'));
    const piece = board.fake.book.cards[0].pieces.find((p) => p.title === 'First').id;
    await board.fake.stop();
    expect(await board.run('text', piece)).toEqual({ code: 0, out: 'Text of first' });
    expect((await board.run('text', rfc)).out).toMatch(/approved plan/);
    const shown = await board.run('show', piece);
    expect([shown.code, shown.out.includes(board.fake.url)]).toEqual([3, true]);
  });

  it('A7: a card or piece that is not on this board is code 1 and says it may be the wrong machine', async () => {
    const board = await boardCtx();
    const card = await board.run('show', 't-000999');
    expect([card.code, /wrong machine/.test(card.out)]).toEqual([1, true]);
    const piece = await board.run('show', 's-000999');
    expect([piece.code, /branch/.test(piece.out)]).toEqual([1, true]);
    expect((await board.run('comment', 't-000999', '--body-file', board.file('hi'))).out).toMatch(/wrong machine/);
  });

  it('the commands of the lease and the PR are not there yet, and call nothing', async () => {
    const board = await boardCtx();
    for (const args of [['start', 's-1'], ['renew', 't-1'], ['release', 't-1'], ['block', 's-1', '--reason', 'x'], ['finish', 's-1', '--pr', '3']]) {
      const result = await board.run(...args);
      expect([result.code, /later version/.test(result.out)], args[0]).toEqual([2, true]);
    }
    expect(board.fake.requests).toEqual([]);
  });

  it('the trailer names the piece and calls nothing', async () => {
    const board = await boardCtx();
    expect(await board.run('trailer', 's-abc', '--base', 'main')).toEqual({ code: 0, out: 'Loopwright-Task: agentask:s-abc' });
    expect(board.fake.requests).toEqual([]);
  });
});
