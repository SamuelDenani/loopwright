import { describe, it, expect, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { main } from '../../tracker/cli.mjs';
import { readUpstream, UPSTREAM } from '../../tracker/adapters/upstream.mjs';
import { writeRfc, addTask } from '../../tracker/lib/rfc-folder.mjs';
import { TrackerError } from '../../tracker/lib/errors.mjs';
import { cleanup } from './ctx.mjs';
import { ghCtx, ok, bad, absent, issue } from './fake-gh.mjs';

afterEach(cleanup);

const read = (answer) => {
  const { ctx, calls } = ghCtx({ 'GET repos/up/proj/issues/7': answer });
  return { ctx, calls, result: readUpstream(ctx, 'up/proj#7') };
};

describe('UPSTREAM', () => {
  it.each(['up/proj#7', 'a.b/c_d-e#10'])('takes %s', (spec) => expect(UPSTREAM.test(spec)).toBe(true));
  it.each(['up/proj#0', 'up/proj', 'proj#7', 'up/proj#07', '#7', 'up/proj/x#7'])('refuses %s', (spec) => expect(UPSTREAM.test(spec)).toBe(false));
});

describe('readUpstream', () => {
  it('reads the issue with one plain GET', async () => {
    const { ctx, calls, result } = read(ok(issue(7, { title: 'Crash' })));
    expect(await result).toEqual({ title: 'Crash' });
    expect(calls).toHaveLength(1);
    expect(calls[0].args).toEqual(['api', 'repos/up/proj/issues/7']);
    expect(calls[0].method).toBe('GET');
    expect(calls[0].cwd).toBe(ctx.root);
  });

  it('refuses, exit 1, an issue that is not there', async () => {
    const error = await read(bad('gh: Not Found (HTTP 404)')).result.catch((e) => e);
    expect(error).toBeInstanceOf(TrackerError);
    expect(error.code).toBe(1);
    expect(error.message).toMatch(/does not exist, or this login cannot see it/);
  });

  it('refuses, exit 1, a pull request', async () => {
    const error = await read(ok({ ...issue(7), pull_request: {} })).result.catch((e) => e);
    expect(error.code).toBe(1);
    expect(error.message).toMatch(/pull request/);
  });

  it.each([['no gh', absent()], ['HTTP 502', bad('HTTP 502')], ['an array', ok([])], ['not JSON', { status: 0, stdout: 'x', stderr: '' }]])(
    'exit 3 when it could not ask: %s',
    async (_name, answer) => {
      const error = await read(answer).result.catch((e) => e);
      expect(error).toBeInstanceOf(TrackerError);
      expect(error.code).toBe(3);
    },
  );
});

describe('tracker link', () => {
  const ISSUE = 'GET repos/up/proj/issues/7';
  function linked(routes = { [ISSUE]: ok(issue(7, { title: 'Crash' })) }) {
    const { ctx, calls, writes } = ghCtx(routes);
    const { slug } = writeRfc(ctx.root, { card: 't-1', title: 'An RFC', original: 'o', text: 't' });
    addTask(ctx.root, slug, { ref: 's-3c4d', title: 'A task', text: 'x' });
    const file = join(ctx.root, 'docs/rfcs', slug, 'index.json');
    return { ctx, calls, writes, file, index: () => JSON.parse(readFileSync(file, 'utf8')), text: () => readFileSync(file, 'utf8') };
  }
  const get = (calls) => calls.map((c) => `${c.method} ${c.path}`);

  it('links a task with one read and no write', async () => {
    const { ctx, calls, writes, index } = linked();
    const { code, out } = await main(['link', 's-3c4d', '--issue', 'up/proj#7'], ctx);
    expect(out).toBe('linked s-3c4d to up/proj#7: Crash');
    expect(code).toBe(0);
    expect(index().tasks[0].upstream).toBe('up/proj#7');
    expect(index().upstream).toBeUndefined();
    expect(get(calls)).toEqual(['GET repos/up/proj/issues/7']);
    expect(writes()).toEqual([]);
  });

  it('links an RFC, and leaves the tasks alone', async () => {
    const { ctx, calls, writes, index } = linked();
    const before = linked().index().tasks;
    expect((await main(['link', 't-1', '--issue', 'up/proj#7'], ctx)).code).toBe(0);
    expect(index().upstream).toBe('up/proj#7');
    expect(index().tasks).toEqual(before);
    expect(get(calls)).toEqual(['GET repos/up/proj/issues/7']);
    expect(writes()).toEqual([]);
  });

  it.each([
    ['a pull request', ok({ ...issue(7), pull_request: {} }), /pull request/],
    ['an issue that is missing', bad('gh: Not Found (HTTP 404)'), /does not exist/],
  ])('refuses %s and records nothing', async (_name, answer, words) => {
    const { ctx, text } = linked({ [ISSUE]: answer });
    const before = text();
    const { code, out } = await main(['link', 's-3c4d', '--issue', 'up/proj#7'], ctx);
    expect(code).toBe(1);
    expect(out).toMatch(words);
    expect(text()).toBe(before);
  });

  it.each(['o/r#7', 'O/R#7'])('refuses %s, the issue of origin, before any call', async (spec) => {
    const { ctx, calls, text } = linked();
    const before = text();
    const { code, out } = await main(['link', 's-3c4d', '--issue', spec], ctx);
    expect(code).toBe(1);
    expect(out).toContain('origin');
    expect(calls).toEqual([]);
    expect(text()).toBe(before);
  });

  it.each(['up/proj', '#7', 'up/proj#x', 'up/proj#0', 'https://github.com/up/proj/issues/7'])('refuses %s as not owner/repo#N, with the usage', async (spec) => {
    const { ctx, calls, text } = linked();
    const before = text();
    const { code, out } = await main(['link', 's-3c4d', '--issue', spec], ctx);
    expect(code).toBe(2);
    expect(out).toContain('Usage: tracker link');
    expect(calls).toEqual([]);
    expect(text()).toBe(before);
  });

  it('refuses a ref without a folder, before any call', async () => {
    const { ctx, calls } = linked();
    const { code, out } = await main(['link', 's-zzzz', '--issue', 'up/proj#7'], ctx);
    expect(code).toBe(1);
    expect(out).toMatch(/is not in this checkout/);
    expect(calls).toEqual([]);
  });

  it('says that a plain GitHub issue has no RFC folder, and writes nothing', async () => {
    const { ctx, writes } = ghCtx({ 'GET issues/5': ok(issue(5)) });
    const { code, out } = await main(['link', '5', '--issue', 'up/proj#7'], ctx);
    expect(code).toBe(1);
    expect(out).toMatch(/plain GitHub issue has no RFC folder/);
    expect(writes()).toEqual([]);
  });
});
