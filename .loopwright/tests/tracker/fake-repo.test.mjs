import { describe, it, expect } from 'vitest';
import { ghCtx } from './fake-gh.mjs';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { boardCtx, setTracker, writes } from './board-ctx.mjs';
import { repoRoutes } from './fake-repo.mjs';
import { prOf, LIST } from './fake-pulls.mjs';

const start = (options) => {
  const repo = repoRoutes(options);
  const { ctx, calls } = ghCtx(repo);
  const get = (path) => JSON.parse(ctx.exec('gh', ['api', `repos/o/r/${path}`]).stdout);
  const send = (method) => (path, body) => ctx.exec('gh', ['api', `repos/o/r/${path}`, '--method', method, '--input', '-'], { input: JSON.stringify(body) });
  return { repo, get, post: send('POST'), patch: send('PATCH'), calls };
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

describe('the fake repository, closing and moving issues', () => {
  it('closes with a reason on PATCH, and a new issue has none and belongs to o/r', () => {
    const { repo, patch, post } = start();
    const made = repo.seed({ title: 'a' });
    expect(made).toMatchObject({ state: 'open', state_reason: null, repository_url: 'https://api.github.com/repos/o/r' });
    const answer = JSON.parse(patch('issues/1', { state: 'closed', state_reason: 'completed' }).stdout);
    expect(answer).toMatchObject({ number: 1, state: 'closed', state_reason: 'completed' });
    expect(repo.issues[0]).toMatchObject({ state: 'closed', state_reason: 'completed' });
    expect(patch('issues/9', { state: 'closed' })).toMatchObject({ status: 1, stderr: 'HTTP 404' });
    expect(post('issues', { title: 'b' }).status).toBe(0);
  });

  it('stores comments, listed per issue and empty by default', () => {
    const { repo, get, post } = start();
    repo.seed({});
    repo.seed({});
    const page = 'issues/1/comments?per_page=100&page=1';
    expect(get(page)).toEqual([]);
    expect(post('issues/1/comments', { body: 'done' }).status).toBe(0);
    expect(get(page)).toEqual([{ id: expect.any(Number), body: 'done', author_association: 'OWNER' }]);
    expect(get('issues/2/comments?per_page=100&page=1')).toEqual([]);
    expect(repo.comments(1).map((c) => c.body)).toEqual(['done']);
    expect(repo.comments(2)).toEqual([]);
  });

  it('closes, reopens, removes and moves issues from the test', () => {
    const { repo, get } = start();
    repo.seed({});
    repo.seed({});
    repo.close(1, 'not_planned');
    expect(get('issues/1')).toMatchObject({ state: 'closed', state_reason: 'not_planned' });
    repo.reopen(1);
    expect(get('issues/1')).toMatchObject({ state: 'open', state_reason: 'reopened' });
    repo.move(1);
    expect(get('issues/1').repository_url).toBe('https://api.github.com/repos/x/y');
    repo.remove(2);
    expect(() => get('issues/2')).toThrow();
    expect(get('issues?state=all&per_page=100&page=1').map((i) => i.number)).toEqual([1]);
  });

  it('counts the new writes for failOn and lostAfter', () => {
    const { repo, patch, post } = start();
    repo.seed({});
    repo.seed({});
    repo.failOn('PATCH issues/2');
    expect(patch('issues/2', { state: 'closed' })).toEqual({ status: 1, stdout: '', stderr: 'HTTP 502' });
    expect(repo.issues[1].state).toBe('open');
    expect(patch('issues/2', { state: 'closed' }).status).toBe(0);
    repo.failOn('POST issues/1/comments');
    expect(post('issues/1/comments', { body: 'x' }).status).toBe(1);
    expect(repo.comments(1)).toEqual([]);
    repo.lostAfter(2);
    expect(() => post('issues/1/comments', { body: 'y' })).toThrow('lost');
    expect(repo.comments(1)).toHaveLength(1);
  });

  it('serves the pulls it is given, as the single one and as the first page of the list', () => {
    const pulls = [prOf(9, { merged: true, body: 'Closes #1' })];
    const { get } = start({ pulls });
    expect(get('pulls/9')).toMatchObject({ number: 9, merged: true, body: 'Closes #1' });
    expect(get(`${LIST}1`)).toEqual(pulls);
    expect(() => get('pulls/8')).toThrow();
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
