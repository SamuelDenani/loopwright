import { describe, it, expect, afterEach } from 'vitest';
import { main } from '../../tracker/cli.mjs';
import { cleanup } from './ctx.mjs';
import { ghCtx, ok, bodyFile } from './fake-gh.mjs';

const answer = { id: 555, html_url: 'https://github.com/o/r/issues/7#issuecomment-555' };
const sent = (calls) => calls.map(({ method, path, body }) => ({ method, path, body }));

describe('tracker comment', () => {
  afterEach(cleanup);

  it('posts a comment and prints its id, then its address', async () => {
    const { ctx, calls } = ghCtx({ 'POST issues/7/comments': ok(answer) });
    const out = await main(['comment', '7', '--body-file', bodyFile(ctx, 'hello')], ctx);
    expect(out).toEqual({ code: 0, out: `555\n${answer.html_url}` });
    expect(sent(calls)).toEqual([{ method: 'POST', path: 'issues/7/comments', body: { body: 'hello' } }]);
  });

  it('with --replace edits that comment in place, and prints the same two lines', async () => {
    const { ctx, calls } = ghCtx({ 'PATCH issues/comments/555': ok(answer) });
    const out = await main(['comment', '7', '--body-file', bodyFile(ctx, 'v2'), '--replace', '555'], ctx);
    expect(out).toEqual({ code: 0, out: `555\n${answer.html_url}` });
    expect(sent(calls)).toEqual([{ method: 'PATCH', path: 'issues/comments/555', body: { body: 'v2' } }]);
  });

  it.each([['abc'], ['12x'], ['0'], ['']])('refuses --replace %j with a usage error and no call', async (id) => {
    const { ctx, calls } = ghCtx({});
    const out = await main(['comment', '7', '--body-file', bodyFile(ctx, 'v2'), '--replace', id], ctx);
    expect(out.code).toBe(2);
    expect(out.out).toMatch(/--replace.*Usage: tracker comment/s);
    expect(calls).toEqual([]);
  });
});
