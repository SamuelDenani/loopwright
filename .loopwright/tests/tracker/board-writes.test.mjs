import { describe, it, expect } from 'vitest';
import { createBoard } from '../../tracker/lib/board.mjs';

const answering = (status, text, type) => async () => new Response(text, { status, headers: { 'content-type': type } });
const board = (fetchStub) => createBoard({ url: 'http://board.test', fetch: fetchStub });

describe('board writes that got a 5xx answer', () => {
  it.each([
    [500, 'Internal Server Error', 'text/plain'],
    [502, '{"error":"bad gateway"}', 'application/json'],
    [504, '<html>gateway timeout</html>', 'text/html'],
  ])('a %i to a write may have gone through, names the status, and never sends the user to GitHub', async (status, text, type) => {
    const error = await board(answering(status, text, type)).addPiece('t-1', 'x').catch((e) => e);
    expect(error.code).toBe(3);
    expect(error.message).toMatch(/may have gone through/);
    expect(error.message).toMatch(/look at the board.*same command again/is);
    expect(error.message).toContain(`HTTP ${status}`);
    expect(error.message).toContain('http://board.test');
    expect(error.message).not.toMatch(/github/i);
  });

  it.each([
    ['a plain-text 500', answering(500, 'Internal Server Error', 'text/plain')],
    ['a JSON 500', answering(500, '{"error":"boom"}', 'application/json')],
  ])('%s on a read keeps the way out and does not say the change may have gone through', async (_name, fetchStub) => {
    const error = await board(fetchStub).card('t-1').catch((e) => e);
    expect(error.code).toBe(3);
    expect(error.message).toContain('--tracker github');
    expect(error.message).not.toMatch(/may have gone through/);
  });
});
