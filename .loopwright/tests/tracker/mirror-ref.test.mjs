import { describe, it, expect, afterEach } from 'vitest';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { main } from '../../tracker/cli.mjs';
import { writeRfc, addTask, setMirror } from '../../tracker/lib/rfc-folder.mjs';
import { cleanup } from './ctx.mjs';
import { ghCtx, bodyFile, ok, issue } from './fake-gh.mjs';
import { markerLine, markerOf, mirrorRefusal } from '../../tracker/lib/marker.mjs';
import { TrackerError } from '../../tracker/lib/errors.mjs';

describe('the marker', () => {
  const line = markerLine('s-3c4d');
  const issue = (author_association, body = `Some text\n\n${line}\n`) => ({ body, author_association });

  it('writes the line', () => {
    expect(line).toBe('Mirror of agentask:s-3c4d. The status is on the board.');
  });

  it.each(['OWNER', 'MEMBER', 'COLLABORATOR'])('reads it from %s', (a) => {
    expect(markerOf(issue(a))).toBe('s-3c4d');
  });

  it.each(['CONTRIBUTOR', 'FIRST_TIMER', 'FIRST_TIME_CONTRIBUTOR', 'MANNEQUIN', 'NONE', undefined])(
    'ignores it from %s',
    (a) => {
      expect(markerOf(issue(a))).toBeNull();
    },
  );

  it('is null without a body', () => {
    expect(markerOf(issue('OWNER', null))).toBeNull();
  });

  it('counts only the last non-blank line', () => {
    expect(markerOf(issue('OWNER', `${line}\nmore text\n`))).toBeNull();
  });

  it('needs a [ts]-… ref', () => {
    expect(markerOf(issue('OWNER', markerLine('x-3c4d')))).toBeNull();
  });

  it('reads CRLF line ends and trailing spaces', () => {
    expect(markerOf(issue('OWNER', `text\r\n\r\n${line}  \r\n\r\n`))).toBe('s-3c4d');
  });

  it('refuses with code 1 and names the ref', () => {
    const e = mirrorRefusal('42', 's-3c4d');
    expect(e).toBeInstanceOf(TrackerError);
    expect(e.code).toBe(1);
    expect(e.message).toBe('#42 mirrors s-3c4d. Use s-3c4d.');
  });
});

afterEach(cleanup);

const COMMANDS = (ctx, n = '42') => ({
  show: ['show', n],
  text: ['text', n],
  write: ['write', n, '--body-file', bodyFile(ctx, 'text')],
  comment: ['comment', n, '--body-file', bodyFile(ctx, 'text')],
  block: ['block', n, '--reason', 'why'],
  'add-task': ['add-task', n, '--title', 'T', '--body-file', bodyFile(ctx, 'text')],
  finish: ['finish', n, '--pr', '5'],
  trailer: ['trailer', n, '--base', 'main'],
  link: ['link', n, '--issue', 'up/proj#7'],
  pr: ['pr', n, '--url', 'https://github.com/o/r/pull/5', '--state', 'open'],
  reconcile: ['reconcile', n],
  start: ['start', n],
  renew: ['renew', n],
  release: ['release', n],
});

function folder(fields = { issue: '42', issues: 'o/r' }) {
  const { ctx, calls } = ghCtx({});
  const { slug } = writeRfc(ctx.root, { card: 't-1', title: 'An RFC', original: 'o', text: 't' });
  addTask(ctx.root, slug, { ref: 's-3c4d', title: 'A task', text: 'x' });
  setMirror(ctx.root, slug, 's-3c4d', fields);
  return { ctx, calls, slug };
}

describe('a mirror is not a reference', () => {
  it('has every command that takes a reference in the table', async () => {
    const { ctx } = folder();
    const dir = join(import.meta.dirname, '../../tracker/commands');
    const takers = [];
    for (const file of readdirSync(dir).filter((f) => f.endsWith('.mjs'))) {
      const { spec } = await import(join(dir, file));
      if (spec?.positionals?.some((p) => p === 'ref' || p === 'rfc')) takers.push(file.slice(0, -4));
    }
    expect(Object.keys(COMMANDS(ctx)).sort()).toEqual(takers.sort());
  });

  it.each(Object.keys(COMMANDS(folder().ctx)))('refuses the number in %s with no call to GitHub', async (name) => {
    const { ctx, calls } = folder();
    expect(await main(COMMANDS(ctx)[name], ctx)).toEqual({ code: 1, out: '#42 mirrors s-3c4d. Use s-3c4d.' });
    expect(calls).toEqual([]);
  });

  it.each(['#42', '042'])('reads %s as the same number', async (text) => {
    const { ctx, calls } = folder();
    expect(await main(['show', text], ctx)).toEqual({ code: 1, out: '#42 mirrors s-3c4d. Use s-3c4d.' });
    expect(calls).toEqual([]);
  });

  it('refuses the number of the RFC itself', async () => {
    const { ctx, slug, calls } = folder();
    setMirror(ctx.root, slug, null, { issue: '41', issues: 'o/r' });
    expect(await main(['show', '41'], ctx)).toEqual({ code: 1, out: '#41 mirrors t-1. Use t-1.' });
    expect(calls).toEqual([]);
  });

  it('does not refuse the ref of the piece itself', async () => {
    const { ctx } = folder();
    expect((await main(['show', 's-3c4d'], ctx)).out).not.toContain('mirrors');
  });

  it('refuses a number recorded for another repository, naming both', async () => {
    const { ctx, calls } = folder({ issue: '42', issues: 'other/x' });
    const { code, out } = await main(['show', '42'], ctx);
    expect(code).toBe(1);
    expect(out).toContain('other/x');
    expect(out).toContain('o/r');
    expect(out).toContain('s-3c4d');
    expect(calls).toEqual([]);
  });
});

describe('a mirror is not a reference, by its marker', () => {
  const marked = (author_association) => ({ 'GET issues/42': ok(issue(42, { body: `text\n\n${markerLine('s-3c4d')}`, author_association })) });
  const BY_MARKER = ['show', 'text', 'write', 'comment', 'block', 'add-task', 'finish', 'trailer', 'link', 'pr', 'reconcile', 'start', 'renew', 'release'];

  it.each(['OWNER', 'MEMBER', 'COLLABORATOR'])('refuses every command for an issue marked by %s, with nothing written', async (who) => {
    for (const name of BY_MARKER) {
      const { ctx, writes } = ghCtx(marked(who));
      expect(await main(COMMANDS(ctx)[name], ctx), name).toEqual({ code: 1, out: '#42 mirrors s-3c4d. Use s-3c4d.' });
      expect(writes(), name).toEqual([]);
    }
  });

  it.each(['comment', 'block'])('%s reads the issue once and only that', async (name) => {
    const { ctx, calls } = ghCtx(marked('OWNER'));
    await main(COMMANDS(ctx)[name], ctx);
    expect(calls.map((c) => `${c.method} ${c.path}`)).toEqual(['GET issues/42']);
  });

  it.each(['NONE', 'CONTRIBUTOR'])('treats a marker from %s as an ordinary issue', async (who) => {
    const { ctx, writes } = ghCtx({ ...marked(who), 'POST issues/42/comments': ok({ id: 9, html_url: 'u' }) });
    expect((await main(COMMANDS(ctx).comment, ctx)).code).toBe(0);
    expect(writes().map((c) => c.path)).toEqual(['issues/42/comments']);
  });
});
