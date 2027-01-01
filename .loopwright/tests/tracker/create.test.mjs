import { describe, it, expect, afterEach } from 'vitest';
import { main } from '../../tracker/cli.mjs';
import { cleanup } from './ctx.mjs';
import { ghCtx, ok, bad, issue, bodyFile } from './fake-gh.mjs';

const ORIGINAL = '## Original deliberation (pre-refinement)';
const run = (ctx, ...args) => main(args, ctx);
const sent = (calls) => calls.filter((call) => call.method !== 'GET').map(({ method, path, body }) => ({ method, path, body }));

describe('create-rfc and write (A2)', () => {
  afterEach(cleanup);

  it('creates an RFC with the rfc label and prints its number, then its address', async () => {
    const { ctx, calls } = ghCtx({ 'POST issues': ok(issue(71)) });
    const out = await run(ctx, 'create-rfc', '--title', 'My RFC', '--body-file', bodyFile(ctx, 'The idea'));
    expect(out).toEqual({ code: 0, out: '71\nhttps://github.com/o/r/issues/71' });
    expect(sent(calls)).toEqual([{ method: 'POST', path: 'issues', body: { title: 'My RFC', body: 'The idea', labels: ['rfc'] } }]);
  });

  it('writes twice: keeps the first body as a comment once, and edits the body both times', async () => {
    const comments = [];
    let body = 'first body';
    const { ctx, calls } = ghCtx({
      'GET issues/71': () => ok(issue(71, { body })),
      'GET issues/71/comments?per_page=100&page=1': () => ok(comments),
      'POST issues/71/comments': (sentBody) => { comments.push(sentBody); return ok({ html_url: 'https://github.com/o/r/issues/71#c1' }); },
      'PATCH issues/71': (sentBody) => { body = sentBody.body; return ok(issue(71, { body })); },
    });
    const write = (text) => run(ctx, 'write', '71', '--body-file', bodyFile(ctx, text));
    expect((await write('second body')).code).toBe(0);
    expect((await write('third body')).code).toBe(0);
    expect(sent(calls)).toEqual([
      { method: 'POST', path: 'issues/71/comments', body: { body: `${ORIGINAL}\n\nfirst body` } },
      { method: 'PATCH', path: 'issues/71', body: { body: 'second body' } },
      { method: 'PATCH', path: 'issues/71', body: { body: 'third body' } },
    ]);
  });
});

describe('add-task (A2)', () => {
  afterEach(cleanup);

  it('adds two tasks with an edge between them, through the numeric ids', async () => {
    const created = [issue(72), issue(73)];
    const { ctx, calls } = ghCtx({
      'GET issues/71': ok(issue(71)),
      'GET issues/72': ok(issue(72)),
      'POST issues': () => ok(created.shift()),
      'POST issues/71/sub_issues': ok({}),
      'POST issues/73/dependencies/blocked_by': ok({}),
    });
    const first = await run(ctx, 'add-task', '71', '--title', 'First', '--body-file', bodyFile(ctx, 'one'));
    const second = await run(ctx, 'add-task', '71', '--title', 'Task: Second', '--body-file', bodyFile(ctx, 'two'), '--blocked-by', '#72', '--label', 'ops', '--label', 'task');
    expect([first.out.split('\n')[0], second.out.split('\n')[0]]).toEqual(['72', '73']);
    expect(sent(calls)).toEqual([
      { method: 'POST', path: 'issues', body: { title: 'Task: First', body: 'one', labels: ['task'] } },
      { method: 'POST', path: 'issues/71/sub_issues', body: { sub_issue_id: 1072 } },
      { method: 'POST', path: 'issues', body: { title: 'Task: Second', body: 'two', labels: ['task', 'ops'] } },
      { method: 'POST', path: 'issues/71/sub_issues', body: { sub_issue_id: 1073 } },
      { method: 'POST', path: 'issues/73/dependencies/blocked_by', body: { issue_id: 1072 } },
    ]);
  });

  it('creates nothing when a blocker is wrong', async () => {
    const { ctx, calls } = ghCtx({ 'GET issues/71': ok(issue(71)), 'GET issues/99': bad('gh: Not Found (HTTP 404)') });
    const result = await run(ctx, 'add-task', '71', '--title', 'T', '--body-file', bodyFile(ctx, 'x'), '--blocked-by', '99');
    expect(result.code).toBe(1);
    expect(sent(calls)).toEqual([]);
  });
});

describe('add-task when a link fails (A2)', () => {
  afterEach(cleanup);

  it.each([
    ['the sub-issue link', 'POST issues/71/sub_issues', /created #72.*sub-issue of #71/is],
    ['a blocked-by edge', 'POST issues/72/dependencies/blocked_by', /created #72.*blocked-by 70/is],
  ])('says what was created when %s fails, so nobody creates it twice', async (_name, failing, message) => {
    const { ctx } = ghCtx({
      'GET issues/71': ok(issue(71)),
      'GET issues/70': ok(issue(70)),
      'POST issues': ok(issue(72)),
      'POST issues/71/sub_issues': ok({}),
      'POST issues/72/dependencies/blocked_by': ok({}),
      [failing]: bad('gh: Validation Failed (HTTP 422)'),
    });
    const result = await run(ctx, 'add-task', '71', '--title', 'T', '--body-file', bodyFile(ctx, 'x'), '--blocked-by', '70');
    expect(result.code).toBe(1);
    expect(result.out).toMatch(message);
    expect(result.out).toMatch(/do not create it again/i);
  });
});

describe('text that must arrive unchanged (A7)', () => {
  afterEach(cleanup);

  it('sends a title and a body with quotes, backticks, $(...) and line breaks as JSON on stdin, never in the arguments', async () => {
    const nasty = 'He said "hi" and \'bye\'\n`whoami` $(rm -rf /) ${HOME} \\n \\\\ end\r\nlast';
    const { ctx, calls } = ghCtx({ 'POST issues': ok(issue(71)) });
    await run(ctx, 'create-rfc', '--title', nasty, '--body-file', bodyFile(ctx, nasty));
    expect(calls[0].body).toEqual({ title: nasty, body: nasty, labels: ['rfc'] });
    expect(calls[0].args.join(' ')).not.toContain('whoami');
    const padded = '\n\n  body with edges  \n\n';
    const spaces = ghCtx({ 'POST issues': ok(issue(71)) });
    await run(spaces.ctx, 'create-rfc', '--title', '  padded title  ', '--body-file', bodyFile(spaces.ctx, padded));
    expect(spaces.calls[0].body).toEqual({ title: '  padded title  ', body: padded, labels: ['rfc'] });
    const comment = ghCtx({ 'GET issues/7': ok(issue(7)), 'POST issues/7/comments': ok({ id: 1, html_url: 'u' }) });
    await run(comment.ctx, 'comment', '7', '--body-file', bodyFile(comment.ctx, nasty));
    expect(comment.calls[1].body).toEqual({ body: nasty });
  });
});
