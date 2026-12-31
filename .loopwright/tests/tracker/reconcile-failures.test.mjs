import { describe, it, expect, afterEach } from 'vitest';
import { main } from '../../tracker/cli.mjs';
import { boardCtx, rfcWithTasks, piece, posts } from './board-ctx.mjs';
import { cleanup } from './ctx.mjs';
import { bad, ghCtx, issue, ok } from './fake-gh.mjs';
import { LIST, prOf, pullRoutes, serve } from './fake-pulls.mjs';

afterEach(cleanup);

const trailer = (ref) => `Loopwright-Task: agentask:${ref}`;

async function scene(build, extra) {
  const board = await boardCtx();
  const made = await rfcWithTasks(board, 'One', 'Two');
  board.fake.addSession('sess-1');
  board.ctx.env.AGENTOP_MANAGED_ID = 'sess-1';
  const calls = serve(board, build(made), extra);
  return { board, calls, ...made };
}

describe('reconcile and a status that a person gave a piece', () => {
  it('prints a piece with a status of its own whose PR merged, and leaves it alone', async () => {
    const { board, rfc, tasks } = await scene(({ tasks: [one] }) => [prOf(11, { merged: true, body: trailer(one) })]);
    piece(board, tasks[0]).status = 'waiting_review';
    const before = posts(board).length;
    const result = await board.run('reconcile', rfc);
    expect([result.code, posts(board).length, piece(board, tasks[0]).status]).toEqual([0, before, 'waiting_review']);
    expect(result.out).toMatch(new RegExp(`^${tasks[0]}: PR #11 is merged, but .*waiting_review.*a person.*Left alone\\.$`));
  });
});

describe('reconcile on GitHub and an issue that a person reopened', () => {
  it('prints it, and does not close it again, when a PR of it merged', async () => {
    const { ctx, calls } = ghCtx({
      'GET repo': ok({ full_name: 'o/r' }), 'GET issues/7': ok(issue(7, { created_at: '2026-01-01T00:00:00Z' })),
      'GET issues/7/sub_issues?per_page=100&page=1': ok([issue(8, { state_reason: 'reopened' })]),
      ...pullRoutes([prOf(20, { merged: true, body: 'Closes #8' })]),
    });
    const result = await main(['reconcile', '7'], ctx);
    expect([result.code, calls.filter((call) => call.method !== 'GET')]).toEqual([0, []]);
    expect(result.out).toMatch(/^#8: PR #20 is merged, but a person reopened it\. Left alone\.$/);
  });
});

describe('reconcile that fails in the middle', () => {
  it('shows what it had done, with the error: the first task finished, then GitHub failed on the second', async () => {
    const { board, rfc, tasks } = await scene(({ tasks: [one, two] }) => [prOf(11, { merged: true, body: trailer(one) }), prOf(12, { merged: true, body: trailer(two) })], { 'GET pulls/12': bad('gh: Bad Gateway (HTTP 502)') });
    const result = await board.run('reconcile', rfc);
    expect(result.code).toBe(3);
    expect(result.out).toContain(`${tasks[0]}: finished, PR #11`);
    expect(result.out).toMatch(/502/);
    expect(piece(board, tasks[0]).status).toBe('done');
  });
});

describe('reconcile reads full pages', () => {
  it('stops after a full second page whose last PR is old, and fails if a third is asked for', async () => {
    const { board, rfc } = await scene(() => []);
    const page = (old) => Array.from({ length: 100 }, (_, at) => prOf(100 + at, { body: 'nothing', updated: old && at === 99 ? '2025-12-31T00:00:00Z' : '2026-01-02T00:00:00Z' }));
    const calls = serve(board, [], { [`GET ${LIST}1`]: ok(page(false)), [`GET ${LIST}2`]: ok(page(true)) });
    const result = await board.run('reconcile', rfc);
    expect([result.code, result.out, calls.filter((call) => call.path.startsWith('pulls?')).length]).toEqual([0, `${rfc}: the tracker and the PRs agree`, 2]);
  });
});
