import { describe, it, expect, afterEach } from 'vitest';
import { main } from '../../tracker/cli.mjs';
import { cleanup } from './ctx.mjs';
import { ghCtx, ok, bad, issue, bodyFile } from './fake-gh.mjs';

const paths = (calls) => calls.filter((call) => call.method !== 'GET').map((call) => `${call.method} ${call.path}`);

describe('numbers are normalised', () => {
  afterEach(cleanup);

  it('reads 007 and #007 as 7, for the reference and for --pr', async () => {
    const pull = ok({ merged: true, base: { ref: 'feat/x' } });
    const { ctx, calls } = ghCtx({
      'GET issues/7': ok(issue(7, { state: 'closed' })), 'GET pulls/9': pull, 'GET repo': ok({ default_branch: 'main' }),
    });
    expect((await main(['finish', '#007', '--pr', '009'], ctx)).code).toBe(0);
    expect((await main(['trailer', '007', '--base', 'main'], ctx)).out).toBe('Closes #7');
    expect(calls.map((call) => call.path)).toEqual(['issues/7', 'pulls/9', 'issues/7', 'repo']);
  });

  it.each([['show', '0'], ['show', '#000'], ['finish', '7', '--pr', '0'], ['finish', '7', '--pr', '000']])('%s %s is a usage error', async (...line) => {
    const out = await main(line, ghCtx({}).ctx);
    expect(out).toMatchObject({ code: 2 });
    expect(out.out).toMatch(/Usage: tracker/);
  });
});

describe('add-task with repeated blockers', () => {
  afterEach(cleanup);

  it('sends a blocker once, however it is written', async () => {
    const { ctx, calls } = ghCtx({
      'GET issues/71': ok(issue(71)), 'GET issues/72': ok(issue(72)), 'POST issues': ok(issue(73)),
      'POST issues/71/sub_issues': ok({}), 'POST issues/73/dependencies/blocked_by': ok({}),
    });
    const line = ['add-task', '71', '--title', 'T', '--body-file', bodyFile(ctx, 'x'), '--blocked-by', '72', '--blocked-by', '#72', '--blocked-by', '072'];
    expect((await main(line, ctx)).code).toBe(0);
    expect(paths(calls).filter((call) => call.includes('blocked_by'))).toEqual(['POST issues/73/dependencies/blocked_by']);
    expect(calls.filter((call) => call.path === 'issues/72')).toHaveLength(1);
  });
});

describe('an answer that is not an object where one is needed', () => {
  afterEach(cleanup);
  const EMPTY = { status: 0, stdout: '', stderr: '' };
  const LINES = [
    ['GET issues/7', ['show', '7']], ['GET pulls/9', ['finish', '7', '--pr', '9']],
    ['POST issues', ['create-rfc', '--title', 'T', '--body-file', 'FILE']], ['POST issues/7/comments', ['comment', '7', '--body-file', 'FILE']],
    ['PATCH issues/comments/5', ['comment', '7', '--body-file', 'FILE', '--replace', '5']],
  ];

  it.each(LINES.flatMap(([route, line]) => [[route, 'empty', EMPTY, line], [route, 'null', ok(null), line], [route, 'a list', ok([]), line], [route, 'a string', ok('x'), line]]))(
    '%s answered with %s is exit 3, not a crash', async (route, _kind, answer, line) => {
      const { ctx } = ghCtx({ 'GET issues/7': ok(issue(7)), [route]: answer, 'GET issues/comments/5': ok({ issue_url: 'https://api.github.com/repos/o/r/issues/7' }) });
      const out = await main(line.map((part) => (part === 'FILE' ? bodyFile(ctx, 'text') : part)), ctx);
      expect(out.code).toBe(3);
      expect(out.out).toMatch(/GitHub answered/);
    },
  );
});

describe('what a failure says', () => {
  afterEach(cleanup);

  it('names a clone with no GitHub remote, and does not blame the connection', async () => {
    const out = await main(['show', '7'], ghCtx({}, { remotes: {} }).ctx);
    expect(out.code).toBe(3);
    expect(out.out).toMatch(/no GitHub remote/);
    expect(out.out).toMatch(/git remote add origin/);
    expect(out.out).not.toMatch(/connection/);
  });

  it.each([{}, { env: { GH_REPO: 'x/y' } }])('in a fork clone, %j, asks only the repository of origin (show 7 reads the issue and its sub-issues)', async (extra) => {
    const remotes = { origin: 'git@github.com:o/r.git', upstream: 'https://github.com/x/y' };
    const { ctx, calls } = ghCtx({ 'GET issues/7': ok(issue(7)), 'GET issues/7/sub_issues?per_page=100&page=1': ok([]) }, { remotes, config: { 'remote.upstream.gh-resolved': 'base' }, ...extra });
    expect((await main(['show', '7'], ctx)).code).toBe(0);
    expect(calls.map((call) => call.args[1])).toEqual(['repos/o/r/issues/7', 'repos/o/r/issues/7/sub_issues?per_page=100&page=1']);
  });

  it('does not call a missing repository or link endpoint a bad issue number', async () => {
    const missing = bad('gh: Not Found (HTTP 404)');
    const check = await main(['check'], ghCtx({ 'GET repo': missing }).ctx);
    expect(check.code).toBe(1);
    expect(check.out).toMatch(/not found.*cannot see it/i);
    expect(check.out).not.toMatch(/number/);
  });
});
