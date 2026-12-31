import { describe, it, expect, afterEach } from 'vitest';
import { main } from '../../tracker/cli.mjs';
import { cleanup } from './ctx.mjs';
import { ghCtx, ok, bad, absent, issue } from './fake-gh.mjs';

describe('when gh fails (A4)', () => {
  afterEach(cleanup);

  it.each([
    ['a 404', bad('gh: Not Found (HTTP 404)'), 1, /not found.*this login/i],
    ['a 422', bad('gh: Validation Failed (HTTP 422)'), 1, /refused.*422/i],
    ['a login error', bad('gh: To use GitHub CLI, run: gh auth login', 4), 3, /gh auth login/],
    ['a login error with no hint in the text', bad('something unrelated', 4), 3, /gh auth login/],
    ['an HTTP 403', bad('gh: Forbidden (HTTP 403)'), 3, /answered HTTP 403.*try again/i],
    ['an HTTP 429', bad('gh: rate limit (HTTP 429)'), 3, /answered HTTP 429.*try again/i],
    ['an HTTP 401', bad('gh: Bad credentials (HTTP 401)'), 3, /gh auth login/],
    ['a network error', bad('error connecting to api.github.com'), 3, /did not answer.*try again/i],
    ['a server error', bad('gh: Server Error (HTTP 502)'), 3, /502.*try again/i],
    ['an absent gh', absent(), 3, /not installed.*cli.github.com/i],
    ['an answer that is not JSON', { status: 0, stdout: '<html>', stderr: '' }, 3, /not JSON/],
  ])('%s answers exit %s with a message to act on', async (_name, answer, code, message) => {
    const { ctx } = ghCtx({ 'GET issues/7': answer });
    const result = await main(['show', '7'], ctx);
    expect(result.code).toBe(code);
    expect(result.out).toMatch(message);
  });

  it('fails the same way from a later call, and from check', async () => {
    const { ctx } = ghCtx({ 'GET issues/7': ok(issue(7)), 'GET issues/7/sub_issues?per_page=100&page=1': bad('boom (HTTP 503)') });
    expect((await main(['show', '7'], ctx)).code).toBe(3);
    const check = await main(['check'], ghCtx({ 'GET repo': absent() }).ctx);
    expect(check.code).toBe(3);
  });
});
