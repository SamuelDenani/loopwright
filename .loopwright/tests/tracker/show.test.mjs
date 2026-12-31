import { describe, it, expect, afterEach } from 'vitest';
import { main } from '../../tracker/cli.mjs';
import { cleanup } from './ctx.mjs';
import { ghCtx, ok, bad, issue } from './fake-gh.mjs';

const PAGE = (path, n) => `GET ${path}?per_page=100&page=${n}`;
const label = (name) => ({ name });
const show = async (routes, ref = '10') => {
  const { ctx, calls } = ghCtx(routes);
  const { code, out } = await main(['show', ref], ctx);
  return { code, out, calls, json: code === 0 ? JSON.parse(out) : undefined };
};
const rfc = issue(10, { labels: [label('rfc')] });
const OTHER_REPO = 'https://api.github.com/repos/o2/r2';

describe('tracker show on GitHub issues', () => {
  afterEach(cleanup);

  it('A1: an RFC with three tasks, one closed, one blocked, in the shape of the contract', async () => {
    const tasks = [
      issue(11, { labels: [label('task'), label('ops')] }),
      issue(12, { state: 'closed', state_reason: 'completed' }),
      issue(13, { issue_dependencies_summary: { total_blocked_by: 2 } }),
    ];
    const blockers = [issue(11), issue(5, { repository_url: OTHER_REPO, state: 'closed', state_reason: 'not_planned' })];
    const { code, json, calls } = await show({
      'GET issues/10': ok(rfc),
      [PAGE('issues/10/sub_issues', 1)]: ok(tasks),
      [PAGE('issues/13/dependencies/blocked_by', 1)]: ok(blockers),
    }, '#10');
    expect(code).toBe(0);
    expect(json).toEqual({
      ref: '10', tracker: 'github', kind: 'rfc', title: 'Issue 10', state: 'open', url: 'https://github.com/o/r/issues/10',
      labels: ['rfc'], parent: null, blockedBy: [],
      tasks: [
        { ref: '11', title: 'Issue 11', state: 'open', labels: ['task', 'ops'], blockedBy: [] },
        { ref: '12', title: 'Issue 12', state: 'done', labels: [], blockedBy: [] },
        { ref: '13', title: 'Issue 13', state: 'open', labels: [], blockedBy: [{ ref: '11', state: 'open' }, { ref: 'o2/r2#5', state: 'abandoned' }] },
      ],
    });
    expect(calls.map((call) => call.path)).not.toContain('issues/10/parent');
    expect(calls.every((call) => call.file === 'gh' && call.method === 'GET')).toBe(true);
  });

  it('reads a second page when the first one is full, and stops at a short page', async () => {
    const first = Array.from({ length: 100 }, (_, index) => issue(100 + index));
    const { json } = await show({
      'GET issues/10': ok(rfc),
      [PAGE('issues/10/sub_issues', 1)]: ok(first),
      [PAGE('issues/10/sub_issues', 2)]: ok([issue(200)]),
    });
    expect(json.tasks).toHaveLength(101);
    expect(json.tasks.at(-1).ref).toBe('200');
  });
});

describe('tracker show: parents, states and refusals', () => {
  afterEach(cleanup);

  it('A5: an RFC with no tasks is exit 0 and an empty list', async () => {
    const { code, json } = await show({ 'GET issues/10': ok(rfc), [PAGE('issues/10/sub_issues', 1)]: ok([]) });
    expect(code).toBe(0);
    expect(json.tasks).toEqual([]);
  });

  it('gives a task its parent, and reads a 404 on the parent as no parent', async () => {
    const task = issue(13, { labels: [label('task')], parent_issue_url: 'https://api.github.com/repos/o/r/issues/10' });
    const base = { 'GET issues/13': ok(task), [PAGE('issues/13/sub_issues', 1)]: ok([]) };
    const found = await show({ ...base, 'GET issues/13/parent': ok(rfc) }, '13');
    expect(found.json).toMatchObject({ kind: 'task', parent: { ref: '10', title: 'Issue 10' } });
    const missing = await show({ ...base, 'GET issues/13/parent': bad('gh: No parent issue found (HTTP 404)') }, '13');
    expect(missing.json.parent).toBeNull();
  });

  it('reports an issue that is closed as not planned as abandoned, and a bare issue as no kind', async () => {
    const { json } = await show({
      'GET issues/10': ok(issue(10, { state: 'closed', state_reason: 'duplicate' })),
      [PAGE('issues/10/sub_issues', 1)]: ok([]),
    });
    expect(json).toMatchObject({ kind: null, state: 'abandoned' });
  });

  it('refuses a pull request, with exit 1 and what to do', async () => {
    const { code, out } = await show({ 'GET issues/10': ok(issue(10, { pull_request: {} })) });
    expect(code).toBe(1);
    expect(out).toMatch(/pull request/);
  });
});

describe('tracker text', () => {
  afterEach(cleanup);

  it('prints the body of the issue, and nothing for an issue with no body', async () => {
    const run = (body) => main(['text', '10'], ghCtx({ 'GET issues/10': ok(issue(10, { body })) }).ctx);
    expect(await run('Line one\n`two` $(three)')).toEqual({ code: 0, out: 'Line one\n`two` $(three)' });
    expect(await run(null)).toEqual({ code: 0, out: '' });
  });
});
