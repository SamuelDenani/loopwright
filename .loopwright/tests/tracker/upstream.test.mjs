import { describe, it, expect, afterEach } from 'vitest';
import { readUpstream, UPSTREAM } from '../../tracker/adapters/upstream.mjs';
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
