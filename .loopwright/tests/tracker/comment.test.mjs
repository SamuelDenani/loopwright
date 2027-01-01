import { describe, it, expect, afterEach } from 'vitest';
import { main } from '../../tracker/cli.mjs';
import { cleanup } from './ctx.mjs';
import { ghCtx, ok, bad, bodyFile, issue } from './fake-gh.mjs';

const answer = { id: 555, html_url: 'https://github.com/o/r/issues/7#issuecomment-555' };
const owned = (number) => ({ id: 555, issue_url: `https://api.github.com/repos/o/r/issues/${number}` });
const sent = (calls) => calls.map(({ method, path, body }) => ({ method, path, body }));

afterEach(cleanup);

describe('tracker comment', () => {
  it('posts a comment and prints its id, then its address', async () => {
    const { ctx, calls } = ghCtx({ 'GET issues/7': ok(issue(7)), 'POST issues/7/comments': ok(answer) });
    const out = await main(['comment', '7', '--body-file', bodyFile(ctx, 'hello')], ctx);
    expect(out).toEqual({ code: 0, out: `555\n${answer.html_url}` });
    expect(sent(calls)).toEqual([
      { method: 'GET', path: 'issues/7', body: undefined },
      { method: 'POST', path: 'issues/7/comments', body: { body: 'hello' } },
    ]);
  });

  it('is exit 3 when GitHub answers without the id of the comment', async () => {
    const { ctx } = ghCtx({ 'GET issues/7': ok(issue(7)), 'POST issues/7/comments': ok({ html_url: 'u' }) });
    const out = await main(['comment', '7', '--body-file', bodyFile(ctx, 'hello')], ctx);
    expect(out).toMatchObject({ code: 3, out: expect.stringContaining('without the id of the comment') });
  });
});

describe('tracker comment --replace', () => {
  it('reads the comment, then edits it in place and prints the same two lines', async () => {
    const { ctx, calls } = ghCtx({ 'GET issues/7': ok(issue(7)), 'GET issues/comments/555': ok(owned(7)), 'PATCH issues/comments/555': ok(answer) });
    const out = await main(['comment', '7', '--body-file', bodyFile(ctx, 'v2'), '--replace', '555'], ctx);
    expect(out).toEqual({ code: 0, out: `555\n${answer.html_url}` });
    expect(sent(calls)).toEqual([
      { method: 'GET', path: 'issues/7', body: undefined },
      { method: 'GET', path: 'issues/comments/555', body: undefined },
      { method: 'PATCH', path: 'issues/comments/555', body: { body: 'v2' } },
    ]);
  });

  it('reads --replace 00555 as 555', async () => {
    const { ctx, calls } = ghCtx({ 'GET issues/7': ok(issue(7)), 'GET issues/comments/555': ok(owned(7)), 'PATCH issues/comments/555': ok(answer) });
    expect((await main(['comment', '7', '--body-file', bodyFile(ctx, 'v2'), '--replace', '00555'], ctx)).code).toBe(0);
    expect(calls.map((call) => call.path)).toEqual(['issues/7', 'issues/comments/555', 'issues/comments/555']);
  });

  it.each([['abc'], ['12x'], ['0'], ['']])('refuses --replace %j with a usage error and no call', async (id) => {
    const { ctx, calls } = ghCtx({});
    const out = await main(['comment', '7', '--body-file', bodyFile(ctx, 'v2'), '--replace', id], ctx);
    expect(out.code).toBe(2);
    expect(out.out).toMatch(/--replace.*Usage: tracker comment/s);
    expect(calls).toEqual([]);
  });

  it.each([
    ['a comment of another issue', '7', ok(owned(70)), 1, /comment 555.*issue #70.*#7/is],
    ['issue 60 when 6 was asked for', '6', ok(owned(60)), 1, /comment 555.*issue #60.*#6/is],
    ['a comment with no issue_url', '7', ok({ id: 555 }), 3, /GitHub answered/],
    ['a comment with an issue_url that names no issue', '7', ok({ issue_url: 'https://api.github.com/x' }), 3, /GitHub answered/],
    ['an unknown comment id', '7', bad('gh: Not Found (HTTP 404)'), 1, /Not found/],
  ])('refuses to --replace on %s, and writes nothing', async (_name, ref, found, code, message) => {
    const { ctx, calls } = ghCtx({ [`GET issues/${ref}`]: ok(issue(Number(ref))), 'GET issues/comments/555': found });
    const out = await main(['comment', ref, '--body-file', bodyFile(ctx, 'v2'), '--replace', '555'], ctx);
    expect(out.code).toBe(code);
    expect(out.out).toMatch(message);
    expect(calls.filter((call) => call.method !== 'GET')).toEqual([]);
  });
});
