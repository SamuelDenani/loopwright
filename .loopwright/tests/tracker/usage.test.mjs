import { describe, it, expect, afterEach } from 'vitest';
import { main } from '../../tracker/cli.mjs';
import { cleanup } from './ctx.mjs';
import { ghCtx, bodyFile } from './fake-gh.mjs';

// Each row is a command line, as a function of a real body file. None of them may reach gh.
const LINES = [
  ['show'], ['show', 'abc'], ['show', '1', '2'], ['show', '1', '--nope'], ['text', '#x'],
  ['create-rfc', '--title', 'x'], ['create-rfc', '--body-file', (f) => f],
  ['comment', '7'], ['comment', '7', '--body-file', ''], ['comment', '7', '--body-file', '/no/such/file.md'],
  ['comment', '7', '--body-file', (f) => `${f}.empty`],
  ['write', '7'], ['write', '7', '--body-file'],
  ['add-task', '7', '--body-file', (f) => f], ['add-task', '7', '--title', 'x', '--body-file', (f) => f, '--blocked-by', 't-abc'],
  ['add-task', '7', '--title', 'x', '--body-file', (f) => f, '--blocked-by', 'nope'],
  ['trailer', '7'], ['block', '7'], ['finish', '7'], ['finish', '7', '--pr', 'abc'],
  ['pr', '7', '--url', 'ftp://x', '--state', 'open'], ['pr', '7', '--url', 'https://x/pull/1', '--state', 'done'], ['pr', '7', '--state', 'open'],
  ['block', '7', '--reason', '   '], ['create-rfc', '--title', '  ', '--body-file', (f) => f],
  ['start'], ['renew', '7', '8'], ['release', '--nope'],
  ['link', 's-3c4d', '--issue', 'up/proj'], ['trailer', '7', '--base', 'main', '--repo', 'up'],
];

describe('usage errors', () => {
  afterEach(cleanup);

  it.each(LINES.map((line) => [line.map((part) => (typeof part === 'function' ? '<file>' : part)).join(' '), line]))('%s is exit 2 with a usage line, and no call', async (_name, line) => {
    const { ctx, calls } = ghCtx({});
    const file = bodyFile(ctx, 'text');
    bodyFile(ctx, '  \n', 'body.md.empty');
    const result = await main(line.map((part) => (typeof part === 'function' ? part(file) : part)), ctx);
    expect(result.code).toBe(2);
    expect(result.out).toMatch(/Usage: tracker \w/);
    expect(calls).toEqual([]);
  });
});
