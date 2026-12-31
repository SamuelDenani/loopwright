import { describe, it, expect } from 'vitest';
import { createBoard } from '../../tracker/lib/board.mjs';
import { BoardDown, TrackerError } from '../../tracker/lib/errors.mjs';
import { ghClient } from '../../tracker/lib/gh.mjs';
import { ghCtx, bad } from './fake-gh.mjs';

const answer = (status, body) => async () => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const refused = async () => Promise.reject(new TypeError('fetch failed', { cause: { code: 'ECONNREFUSED' } }));
const stubbed = (fetchStub) => createBoard({ url: 'http://board.test', fetch: fetchStub });

describe('a board that cannot be used is its own class of error', () => {
  it.each([
    ['nothing listening, on a read', () => stubbed(refused).card('t-1')],
    ['nothing listening, on a write', () => stubbed(refused).addPiece('t-1', 'x')],
    ['a 5xx, on a write that may have gone through', () => stubbed(answer(502, {})).addPiece('t-1', 'x')],
    ['an answer of the wrong shape', () => stubbed(answer(200, { hello: 'world' })).card('t-1')],
  ])('%s is a BoardDown with exit 3, the address and the reason', async (_name, call) => {
    const error = await call().catch((e) => e);
    expect(error).toBeInstanceOf(BoardDown);
    expect(error).toBeInstanceOf(TrackerError);
    expect([error.code, error.url, typeof error.why]).toEqual([3, 'http://board.test', 'string']);
  });

  it('a refusal of the board is not one: it answered', async () => {
    const error = await stubbed(answer(422, { reason: 'no' })).card('t-1').catch((e) => e);
    expect(error).not.toBeInstanceOf(BoardDown);
  });

  it('GitHub that cannot be asked is exit 3 and not a BoardDown, whatever its message says', async () => {
    const { ctx } = ghCtx({ 'GET repo': bad('the board at http://board.test is not answering (HTTP 503)') });
    const error = await ghClient(ctx).get('').catch((e) => e);
    expect([error.code, error instanceof BoardDown]).toEqual([3, false]);
  });
});
