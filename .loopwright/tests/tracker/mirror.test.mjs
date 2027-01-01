import { describe, it, expect, afterEach } from 'vitest';
import { cleanup } from './ctx.mjs';
import { ghCtx } from './fake-gh.mjs';
import { repoRoutes } from './fake-repo.mjs';
import { ghClient } from '../../tracker/lib/gh.mjs';
import { markerLine, markerOf } from '../../tracker/lib/marker.mjs';
import { TrackerError } from '../../tracker/lib/errors.mjs';
import { findByCard, setMirror, writeRfc } from '../../tracker/lib/rfc-folder.mjs';
import { issueBody, findMirror, mirrorIssue, ready } from '../../tracker/adapters/mirror.mjs';

afterEach(cleanup);

const REMOTES = { origin: 'https://github.com/o/r.git' };
const start = (options) => {
  const repo = repoRoutes(options);
  const gh = ghCtx(repo, { remotes: REMOTES });
  return { repo, ...gh, env: { ctx: gh.ctx }, client: ghClient(gh.ctx) };
};
const refusal = async (promise) => promise.then(() => null, (error) => error);

describe('ready', () => {
  it('refuses a repository with issues turned off, and says where to turn them on', async () => {
    const { env } = start({ issuesOn: false });
    const error = await refusal(ready(env, null));
    expect(error).toBeInstanceOf(TrackerError);
    expect(error.code).toBe(1);
    expect(error.message).toContain('o/r');
    expect(error.message).toContain('Issues are turned off');
    expect(error.message).toContain('https://github.com/o/r/settings');
  });

  it('resolves when has_issues is not in the answer', async () => {
    const { ctx } = start();
    const routes = { 'GET repo': { status: 0, stdout: JSON.stringify({ full_name: 'o/r' }), stderr: '' } };
    const bare = ghCtx(routes, { remotes: REMOTES });
    await expect(ready({ ctx: bare.ctx }, null)).resolves.toBeUndefined();
    expect(ctx).toBeDefined();
  });

  it('refuses an RFC folder that names another repository, naming both', async () => {
    const { ctx, env } = start();
    writeRfc(ctx.root, { card: 't-1', title: 'X', original: 'o', text: 't' });
    const folder = findByCard(ctx.root, 't-1');
    setMirror(ctx.root, folder.slug, null, { issues: 'other/x' });
    const error = await refusal(ready(env, findByCard(ctx.root, 't-1')));
    expect(error.code).toBe(1);
    expect(error.message).toContain('other/x');
    expect(error.message).toContain('o/r');
  });
});

describe('issueBody', () => {
  it('is the summary, the path and the marker, last', () => {
    const body = issueBody({ summary: 'S', path: 'docs/rfcs/x/rfc.md', ref: 't-1' });
    expect(body).toBe(`S\n\nApproved text: docs/rfcs/x/rfc.md\n\n${markerLine('t-1')}`);
    expect(markerOf({ body, author_association: 'OWNER' })).toBe('t-1');
  });
});

describe('findMirror', () => {
  it('lists by label, state and since, skips pull requests, and returns the marked issue', async () => {
    const { repo, client, calls } = start();
    repo.seed({ labels: ['rfc'], body: issueBody({ summary: 'S', path: 'p', ref: 't-1' }), pull_request: {} });
    const mine = repo.seed({ labels: ['rfc'], body: issueBody({ summary: 'S', path: 'p', ref: 't-1' }) });
    repo.seed({ labels: ['rfc'], body: issueBody({ summary: 'S', path: 'p', ref: 't-2' }) });
    const found = await findMirror(client, { label: 'rfc', ref: 't-1', since: '2026-01-01T00:00:00Z' });
    expect(found.number).toBe(mine.number);
    expect(calls[0].path).toContain('labels=rfc');
    expect(calls[0].path).toContain('state=all');
    expect(calls[0].path).toContain('since=2026-01-01T00%3A00%3A00Z');
  });

  it('returns null when nothing carries the marker', async () => {
    const { client } = start();
    expect(await findMirror(client, { label: 'rfc', ref: 't-1', since: '2026-01-01T00:00:00Z' })).toBeNull();
  });

  // A3: a copied marker from an outside author is not taken.
  it.each(['NONE', 'CONTRIBUTOR'])('does not take an issue whose marker an author_association %s wrote', async (author_association) => {
    const { repo, client } = start();
    repo.seed({ labels: ['rfc'], author_association, body: issueBody({ summary: 'S', path: 'p', ref: 't-1' }) });
    expect(await findMirror(client, { label: 'rfc', ref: 't-1', since: '2026-01-01T00:00:00Z' })).toBeNull();
  });
});

describe('mirrorIssue (create)', () => {
  const base = { summary: 'S', path: 'docs/rfcs/x/rfc.md', since: '2026-01-01T00:00:00Z' };

  it('makes the RFC issue once, labelled rfc, and answers its number and url', async () => {
    const { env, repo, writes } = start();
    const made = await mirrorIssue(env, { ...base, label: 'rfc', title: 'T', ref: 't-1' });
    expect(made).toEqual({ number: '1', url: 'https://github.com/o/r/issues/1' });
    expect(writes()).toHaveLength(1);
    expect(writes()[0]).toMatchObject({ method: 'POST', path: 'issues', body: { title: 'T', labels: ['rfc'] } });
    expect(markerOf({ ...repo.issues[0] })).toBe('t-1');
  });

  it('makes a task issue labelled task plus its labels, and links it by id to the RFC issue', async () => {
    const { env, repo, writes } = start();
    const parent = repo.seed({ labels: ['rfc'] });
    const made = await mirrorIssue(env, { ...base, label: 'task', labels: ['a'], title: 'T', ref: 's-1', parent: parent.number });
    expect(made).toEqual({ number: '2', url: 'https://github.com/o/r/issues/2' });
    expect(writes()[0].body.labels).toEqual(['task', 'a']);
    expect(writes()[1]).toMatchObject({ method: 'POST', path: `issues/${parent.number}/sub_issues`, body: { sub_issue_id: repo.issues[1].id } });
    expect(repo.links).toEqual([{ parent: 1, child: 2 }]);
  });

  it('adopts the issue a run left, and adds only the missing link', async () => {
    const { env, repo, writes } = start();
    const parent = repo.seed({ labels: ['rfc'] });
    repo.seed({ labels: ['task'], body: issueBody({ summary: 'S', path: base.path, ref: 's-1' }) });
    const made = await mirrorIssue(env, { ...base, label: 'task', labels: [], title: 'T', ref: 's-1', parent: parent.number });
    expect(made.number).toBe('2');
    expect(writes().map((call) => call.path)).toEqual(['issues/1/sub_issues']);
  });
});
