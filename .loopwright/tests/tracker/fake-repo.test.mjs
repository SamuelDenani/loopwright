import { describe, it, expect } from 'vitest';
import { ghCtx } from './fake-gh.mjs';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { boardCtx, setTracker, writes } from './board-ctx.mjs';
import { repoRoutes } from './fake-repo.mjs';

const start = (options) => {
  const repo = repoRoutes(options);
  const { ctx, calls } = ghCtx(repo);
  const get = (path) => JSON.parse(ctx.exec('gh', ['api', `repos/o/r/${path}`]).stdout);
  const post = (path, body) => ctx.exec('gh', ['api', `repos/o/r/${path}`, '--method', 'POST', '--input', '-'], { input: JSON.stringify(body) });
  return { repo, get, post, calls };
};

describe('the fake repository', () => {
  it('answers GET repo with issues on, or off', () => {
    expect(start().get('repo')).toEqual({ full_name: 'o/r', default_branch: 'main', has_issues: true });
    expect(start({ issuesOn: false }).get('repo').has_issues).toBe(false);
  });

  it('makes an issue on POST issues and stores it', () => {
    const { repo, post } = start();
    const made = JSON.parse(post('issues', { title: 'T', body: 'B', labels: ['rfc'] }).stdout);
    expect(made).toMatchObject({
      number: 1, title: 'T', body: 'B', html_url: 'https://github.com/o/r/issues/1', labels: [{ name: 'rfc' }],
      author_association: 'OWNER', parent_issue_url: null, updated_at: '2026-01-01T00:00:00.000Z',
    });
    expect(typeof made.id).toBe('number');
    expect(repo.issues).toHaveLength(1);
  });

  it('lists by label and since, with pull requests when seeded', () => {
    const { repo, get } = start();
    repo.seed({ labels: ['rfc'], body: 'old', updated_at: '2025-01-01T00:00:00Z' });
    repo.seed({ labels: ['rfc'], body: 'new', author_association: 'NONE', updated_at: '2026-01-02T00:00:00Z' });
    repo.seed({ labels: ['rfc'], body: 'pr', updated_at: '2026-01-02T00:00:00Z', pull_request: {} });
    repo.seed({ labels: ['task'], body: 'other', updated_at: '2026-01-02T00:00:00Z' });
    const found = get('issues?labels=rfc&state=all&since=2026-01-01T00:00:00Z&per_page=100&page=1');
    expect(found.map((issue) => issue.body)).toEqual(['new', 'pr']);
    expect(found[0].author_association).toBe('NONE');
    expect(get('issues?labels=rfc&state=all&per_page=100&page=2')).toEqual([]);
  });

  it('links a sub-issue once, and answers 422 the second time', () => {
    const { repo, post } = start();
    repo.seed({ labels: ['rfc'] });
    const child = repo.seed({ labels: ['task'] });
    expect(post('issues/1/sub_issues', { sub_issue_id: child.id }).status).toBe(0);
    expect(repo.links).toEqual([{ parent: 1, child: 2 }]);
    expect(child.parent_issue_url).toMatch(/issues\/1$/);
    expect(post('issues/1/sub_issues', { sub_issue_id: child.id })).toMatchObject({ status: 1, stderr: 'HTTP 422' });
    expect(repo.links).toHaveLength(1);
  });

  it('turns issues off from then on', () => {
    const { repo, get } = start();
    repo.issuesOff();
    expect(get('repo').has_issues).toBe(false);
  });

  it('fails the next matching write once, with the stderr gh reads', () => {
    const { repo, post } = start();
    repo.failOn('POST issues');
    expect(post('issues', { title: 'a' })).toEqual({ status: 1, stdout: '', stderr: 'HTTP 502' });
    expect(repo.issues).toHaveLength(0);
    expect(post('issues', { title: 'a' }).status).toBe(0);
    expect(repo.issues).toHaveLength(1);
  });

  it('does the n-th write and then loses the answer', () => {
    const { repo, post } = start();
    repo.lostAfter(2);
    post('issues', { title: 'a' });
    expect(() => post('issues', { title: 'b' })).toThrow('lost');
    expect(repo.issues).toHaveLength(2);
    expect(post('issues', { title: 'c' }).status).toBe(0);
  });
});

describe('the board context with a repository', () => {
  const userFile = (board) => readFileSync(join(board.ctx.home, '.loopwright', 'config.yml'), 'utf8');

  it('serves the repo as the whole gh table, and lists only the writes', async () => {
    const repo = repoRoutes();
    const board = await boardCtx({ repo, tracker: 'integration: agentistics' });
    expect(userFile(board)).toContain('tracker:\n  integration: agentistics\n  agentask:');
    board.ctx.exec('gh', ['api', 'repos/o/r']);
    expect(board.calls).toHaveLength(1);
    expect(writes(board)).toEqual([]);
    board.ctx.exec('gh', ['api', 'repos/o/r/issues', '--method', 'POST', '--input', '-'], { input: '{"title":"t"}' });
    expect(writes(board)).toHaveLength(1);
    expect(repo.issues).toHaveLength(1);
  });

  it('rewrites the setting between two commands, and keeps the default otherwise', async () => {
    const board = await boardCtx();
    expect(userFile(board)).toContain('provider: agentask');
    setTracker(board, 'integration: agentistics');
    expect(userFile(board)).toContain('integration: agentistics');
    expect(userFile(board)).not.toContain('provider: agentask');
    expect(userFile(board)).toContain(`url: ${board.url}`);
  });
});
