import { describe, it, expect, afterEach } from 'vitest';
import { main } from '../../tracker/cli.mjs';
import { cleanup } from './ctx.mjs';
import { bad, ghCtx, issue, ok } from './fake-gh.mjs';
import { LIST, prOf, pullRoutes } from './fake-pulls.mjs';

afterEach(cleanup);

const made = '2026-01-01T00:00:00Z';
const closed = { state: 'closed', state_reason: 'completed' };
const SUBS = 'GET issues/7/sub_issues?per_page=100&page=1';
const foreign = { repository_url: 'https://api.github.com/repos/other/repo' };

// An RFC (#7) with sub-issues, and the PRs. `eight` is the state of #8, which a finished run changes.
function scene({ eight = {}, extra = {} } = {}) {
  const pulls = [
    prOf(20, { merged: true, body: 'Why\n\nCloses #8\nCloses #8' }),
    prOf(21, { open: true, body: 'Part of #9' }),
    prOf(22, { merged: true, body: 'Closes #10' }),
    prOf(23, { merged: true, body: 'Closes #11', fork: true }),
    prOf(24, { merged: true, body: 'This closes #13 later, not today' }),
    prOf(25, { merged: true, body: 'Closes #7' }),
  ];
  const subs = [issue(8, eight), issue(9, closed), issue(10, closed), issue(11), issue(13), issue(14, foreign)];
  return ghCtx({
    'GET repo': ok({ full_name: 'o/r', default_branch: 'main' }), 'GET issues/7': ok(issue(7, { created_at: made })), [SUBS]: ok(subs),
    'GET issues/8': ok(issue(8, eight)), 'POST issues/8/comments': ok({ id: 1, html_url: 'u' }), 'PATCH issues/8': ok(issue(8, closed)),
    ...pullRoutes(pulls), ...extra,
  });
}
const writes = (calls) => calls.filter((call) => call.method !== 'GET').map((call) => `${call.method} ${call.path}`);

describe('reconcile on GitHub issues (A5, A7)', () => {
  it('closes the sub-issue whose PR merged, once, prints a closed one with its PR open, and says nothing of the rest', async () => {
    const { ctx, calls } = scene();
    const result = await main(['reconcile', '7'], ctx);
    expect(result.code).toBe(0);
    expect(result.out.split('\n')).toEqual([
      '#8: finished, PR #20 merged into main',
      '#9: done, but PR #21 is still open. Left alone.',
    ]);
    expect(writes(calls)).toEqual(['POST issues/8/comments', 'PATCH issues/8']);
  });

  it('a second run, with that issue closed, writes nothing', async () => {
    const { ctx, calls } = scene({ eight: closed });
    const result = await main(['reconcile', '7'], ctx);
    expect([result.code, result.out, writes(calls)]).toEqual([0, '#9: done, but PR #21 is still open. Left alone.', []]);
  });

  it('with nothing to say prints one line', async () => {
    const { ctx } = ghCtx({ 'GET repo': ok({ full_name: 'o/r' }), 'GET issues/7': ok(issue(7, { created_at: made })), [SUBS]: ok([issue(8, closed)]), [`GET ${LIST}1`]: ok([prOf(20, { merged: true, body: 'Closes #8' })]) });
    expect(await main(['reconcile', '7'], ctx)).toEqual({ code: 0, out: '#7: the tracker and the PRs agree' });
  });
});

describe('reconcile on GitHub when it cannot ask (A6)', () => {
  it.each([
    ['the PRs', { [`GET ${LIST}1`]: bad('gh: Bad Gateway (HTTP 502)') }],
    ['the sub-issues', { [SUBS]: bad('gh: Bad Gateway (HTTP 502)') }],
  ])('without %s: exit 3 and nothing written', async (_name, extra) => {
    const { ctx, calls } = scene({ extra });
    expect([(await main(['reconcile', '7'], ctx)).code, writes(calls)]).toEqual([3, []]);
  });
});
