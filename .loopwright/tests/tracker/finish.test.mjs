import { describe, it, expect, afterEach } from 'vitest';
import { main } from '../../tracker/cli.mjs';
import { cleanup } from './ctx.mjs';
import { ghCtx, ok, issue } from './fake-gh.mjs';

const pull = (merged, base) => ok({ number: 9, merged, base: { ref: base, repo: { default_branch: 'main' } }, html_url: 'https://github.com/o/r/pull/9' });
const sent = (calls) => calls.filter((call) => call.method !== 'GET').map(({ method, path, body }) => ({ method, path, body }));

const CASES = [
  ['its PR is still open', { pulled: pull(false, 'feat/x'), found: issue(7), code: 1, message: /not merged/i, writes: [] }],
  ['its PR merged into a feature branch', { pulled: pull(true, 'feat/x'), found: issue(7), code: 0, message: /closed #7/, writes: [
    { method: 'POST', path: 'issues/7/comments', body: { body: 'done in #9, merged into feat/x' } },
    { method: 'PATCH', path: 'issues/7', body: { state: 'closed', state_reason: 'completed' } },
  ] }],
  ['its PR merged into the default branch and the issue is closed already', {
    pulled: pull(true, 'main'), found: issue(7, { state: 'closed', state_reason: 'completed' }), code: 0, message: /nothing to do/i, writes: [],
  }],
];

describe('tracker finish (A3)', () => {
  afterEach(cleanup);

  it.each(CASES)('when %s', async (_name, { pulled, found, code, message, writes }) => {
    const { ctx, calls } = ghCtx({
      'GET pulls/9': pulled,
      'GET issues/7': ok(found),
      'POST issues/7/comments': ok({ html_url: 'u' }),
      'PATCH issues/7': ok(found),
    });
    const result = await main(['finish', '7', '--pr', '9'], ctx);
    expect(result.code).toBe(code);
    expect(result.out).toMatch(message);
    expect(sent(calls)).toEqual(writes);
  });
});

describe('trailer, block, check and the commands with nothing to do on GitHub', () => {
  afterEach(cleanup);

  it.each([
    ['the default branch', 'main', 'Closes #7'],
    ['another branch', 'feat/rfc-32', 'Part of #7'],
  ])('A6: the trailer against %s is "%s"', async (_name, base, trailer) => {
    const { ctx } = ghCtx({ 'GET issues/7': ok(issue(7)), 'GET repo': ok({ full_name: 'o/r', default_branch: 'main' }) });
    expect(await main(['trailer', '7', '--base', base], ctx)).toEqual({ code: 0, out: trailer });
  });

  it('block leaves a comment with the reason, and check says which repository answers', async () => {
    const { ctx, calls } = ghCtx({ 'GET issues/7': ok(issue(7)), 'POST issues/7/comments': ok({ id: 1, html_url: 'u' }), 'GET repo': ok({ full_name: 'o/r' }) });
    expect((await main(['block', '7', '--reason', 'waiting for "X"'], ctx)).code).toBe(0);
    expect(sent(calls)[0].body).toEqual({ body: 'Blocked: waiting for "X"' });
    expect(await main(['check'], ctx)).toEqual({ code: 0, out: 'github: o/r answers' });
  });

  it.each([['start', ['7']], ['renew', ['7']], ['release', ['7']], ['pr', ['7', '--url', 'https://github.com/o/r/pull/9', '--state', 'ready']]])(
    '%s says there is nothing to do and only reads the issue',
    async (name, args) => {
      const { ctx, calls, writes } = ghCtx({ 'GET issues/7': ok(issue(7)) });
      const result = await main([name, ...args], ctx);
      expect(result.code).toBe(0);
      expect(result.out).toMatch(/nothing to do/i);
      expect(calls.map((call) => call.path)).toEqual(['issues/7']);
      expect(writes()).toEqual([]);
    },
  );

  it('sends a card reference to the board and never to GitHub, whatever the provider setting says', async () => {
    const { ctx, calls } = ghCtx({});
    ctx.fetch = async () => { throw new TypeError('fetch failed', { cause: { code: 'ECONNREFUSED' } }); };
    const result = await main(['show', 't-abc'], ctx);
    expect([result.code, /--tracker github/.test(result.out), calls]).toEqual([3, true, []]);
    expect((await main(['text', '7'], ghCtx({ 'GET issues/7': ok(issue(7)) }).ctx)).code).toBe(0);
  });
});
