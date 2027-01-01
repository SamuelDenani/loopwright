import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

let host;

vi.mock('../scripts/lib/paths.mjs', () => ({
  get HOST_ROOT() { return host; },
  get LOOPWRIGHT_DIR() { return join(host, '.loopwright'); },
  get SCRIPTS_DIR() { return join(host, '.loopwright/scripts'); },
  get REPORTS_DIR() { return join(host, '.loopwright/reports'); },
  get CONFIG_PATH() { return join(host, '.loopwright/config.json'); },
}));

const { LOCAL_CONTEXT, localGate } = await import('../scripts/local-gate.mjs');

const HEAD = 'a'.repeat(40);
const OTHER = 'b'.repeat(40);
const NONE = '0'.repeat(40);
const pushOf = (sha, ref = 'refs/heads/task') => `refs/heads/task ${sha} ${ref} ${NONE}\n`;

function write(relativePath, payload) {
  const target = join(host, '.loopwright', relativePath);
  mkdirSync(join(target, '..'), { recursive: true });
  writeFileSync(target, JSON.stringify(payload));
}

/** Stands in for git, gh and the two engine scripts, and records every call. */
function fakeRun({
  status = '',
  report = { verdict: 'pass' },
  gateExit = 0,
  gh = [0],
  remotes = { origin: 'https://github.com/o/r.git', upstream: 'https://github.com/x/y.git' },
} = {}) {
  const ghExits = [...gh];
  const calls = [];
  const run = (command, args) => {
    const line = [command === process.execPath ? 'node' : command, ...args].join(' ');
    calls.push(line);
    if (line.startsWith('git rev-parse')) return { status: 0, stdout: `${HEAD}\n`, stderr: '' };
    if (line.startsWith('git remote get-url')) {
      const url = remotes[args[2]];
      return url ? { status: 0, stdout: `${url}\n`, stderr: '' } : { status: 2, stdout: '', stderr: 'no such remote' };
    }
    if (line.startsWith('git status')) return { status: 0, stdout: status, stderr: '' };
    if (line.includes('quality-gate.mjs')) {
      const counts = { blocking: gateExit, warning: 2 };
      if (report) write('reports/quality-gate.json', { counts, context: { commit: HEAD }, ...report });
      return { status: gateExit, stdout: '', stderr: '' };
    }
    if (command === 'gh') return { status: ghExits.shift() ?? 1, stdout: '', stderr: 'gh: No commit found' };
    return { status: 0, stdout: '', stderr: '' };
  };
  return { run, calls, published: () => calls.filter((call) => call.startsWith('gh ')) };
}

let errors;

beforeEach(() => {
  host = mkdtempSync(join(tmpdir(), 'lw-local-gate-'));
  write('config.json', { verdict: { local: true } });
  write('package.json', { dependencies: { typescript: '*' } });
  write('node_modules/typescript/package.json', {});
  errors = [];
  vi.spyOn(console, 'log').mockImplementation(() => undefined);
  vi.spyOn(console, 'error').mockImplementation((message) => errors.push(message));
});

afterEach(() => vi.restoreAllMocks());

describe('localGate — on a push', () => {
  it.each([
    ['the repo has not opted in', { verdict: { local: false } }, pushOf(HEAD)],
    ['the config predates the option', {}, pushOf(HEAD)],
    ['only a tag is pushed', { verdict: { local: true } }, pushOf(HEAD, 'refs/tags/v1')],
    ['a branch is deleted', { verdict: { local: true } }, pushOf(NONE)],
  ])('stays out of the way when %s', (_, config, stdin) => {
    write('config.json', config);
    const { run, calls } = fakeRun();
    expect(localGate({ prePush: true, stdin, run })).toBe(0);
    expect(calls).toEqual([]);
  });

  it('publishes a green verdict on the pushed commit', () => {
    const { run, published } = fakeRun();
    expect(localGate({ prePush: true, stdin: pushOf(HEAD), run })).toBe(0);
    expect(published()).toHaveLength(1);
    expect(published()[0]).toContain(`statuses/${HEAD}`);
    expect(published()[0]).toContain('state=success');
    expect(published()[0]).toContain(`context=${LOCAL_CONTEXT}`);
  });

  it('publishes a red verdict and lets the push through, like CI does', () => {
    const { run, published } = fakeRun({ gateExit: 1, report: { verdict: 'block' } });
    expect(localGate({ prePush: true, stdin: pushOf(HEAD), run })).toBe(0);
    expect(published()[0]).toContain('state=failure');
  });

  it('uploads the commit first when GitHub does not have it yet', () => {
    const { run, calls } = fakeRun({ gh: [1, 0] });
    expect(localGate({ prePush: true, remote: 'upstream', stdin: pushOf(HEAD), run })).toBe(0);
    const upload = calls.findIndex((call) => call.startsWith('git push'));
    expect(calls[upload]).toContain('--no-verify');
    expect(calls[upload]).toContain(`upstream +${HEAD}:refs/loopwright/gate`);
    expect(calls[upload + 1]).toContain('state=success');
  });

  it.each([
    ['origin', 'o/r'],
    ['upstream', 'x/y'],
  ])('posts to the repository of the remote %s, on the first try and on the retry', (remote, repo) => {
    const { run, published } = fakeRun({ gh: [1, 0] });
    expect(localGate({ prePush: true, remote, stdin: pushOf(HEAD), run })).toBe(0);
    expect(published()).toHaveLength(2);
    for (const call of published()) {
      expect(call).toContain(`repos/${repo}/statuses/${HEAD}`);
      expect(call).not.toContain('{owner}');
    }
  });

  it('lets the push through, naming the remote, when git cannot resolve it', () => {
    const { run, published } = fakeRun({ remotes: {} });
    expect(localGate({ prePush: true, remote: 'gone', stdin: pushOf(HEAD), run })).toBe(0);
    expect(published()).toEqual([]);
    expect(errors.join('\n')).toMatch(/not published[^\n]*gone/);
  });

  it('lets the push through without a verdict, and says so, when it cannot publish', () => {
    const { run } = fakeRun({ gh: [1, 1] });
    expect(localGate({ prePush: true, stdin: pushOf(HEAD), run })).toBe(0);
    expect(errors.join('\n')).toMatch(/not published/);
  });
});

describe('localGate — when it cannot reach a verdict', () => {
  function refused(options, stdin = pushOf(HEAD)) {
    const fake = fakeRun(options);
    expect(localGate({ prePush: true, stdin, run: fake.run })).toBe(2);
    expect(fake.published()).toEqual([]);
    return errors.join('\n');
  }

  it('names the command to run when the engine is not installed', () => {
    write('package.json', { dependencies: { typescript: '*', jscpd: '*' } });
    expect(refused()).toMatch(/jscpd[\s\S]*npm ci/);
  });

  it('refuses to score a tree that is not the commit being pushed', () => {
    expect(refused({ status: ' M src/a.ts\n' })).toMatch(/uncommitted/);
    expect(refused({}, pushOf(OTHER))).toMatch(/checked out/);
  });

  it('never publishes a report left over from an earlier run', () => {
    write('reports/quality-gate.json', { verdict: 'pass', context: { commit: HEAD }, counts: {} });
    expect(refused({ gateExit: 1, report: null })).toMatch(/no verdict/);
    expect(existsSync(join(host, '.loopwright/reports/quality-gate.json'))).toBe(false);
  });

  it('refuses a report about another commit', () => {
    expect(refused({ report: { verdict: 'pass', context: { commit: OTHER } } })).toMatch(/no verdict/);
  });
});

describe('localGate — run by hand', () => {
  it('scores HEAD whether or not pushes are gated, and exits with the verdict', () => {
    write('config.json', {});
    expect(localGate({ run: fakeRun().run })).toBe(0);
    expect(localGate({ run: fakeRun({ gateExit: 1, report: { verdict: 'block' } }).run })).toBe(1);
  });

  it('fails when the remote cannot be resolved, without calling gh', () => {
    const { run, published } = fakeRun({ remotes: {} });
    expect(localGate({ run })).toBe(2);
    expect(published()).toEqual([]);
  });

  it('fails when the verdict could not be published, because that was the point', () => {
    expect(localGate({ run: fakeRun({ gh: [1, 1] }).run })).toBe(2);
  });
});
