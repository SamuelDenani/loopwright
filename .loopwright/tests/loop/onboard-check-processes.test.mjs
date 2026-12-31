import { describe, it, expect, vi } from 'vitest';
import { spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { runShell } from '../../loop/lib/shell-run.mjs';
import { check, withTests } from './personas-support.mjs';

// Real processes: each test has 30 s, and leaves nothing of its own running.
const LIMIT = 30_000;
const CALL = resolve(import.meta.dirname, 'fixtures/call.mjs');

const alive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

async function until(done, ms = 8000) {
  for (let waited = 0; waited < ms && !(await done()); waited += 50) await sleep(50);
  return done();
}

const pidOf = (root, name) => Number(readFileSync(join(root, name), 'utf8'));
// No deadline of its own: a process that is not gone ends the test at its limit.
const gone = (pid) => until(() => !alive(pid), LIMIT);

/** The pid that a command wrote, once it is whole (the file is there before the number is). */
async function started(root, name) {
  const written = () => existsSync(join(root, name)) && /^\d+\n$/.test(readFileSync(join(root, name), 'utf8'));
  expect(await until(written, LIMIT)).toBe(true);
  return pidOf(root, name);
}

describe('what check leaves running', () => {
  it('keeps what needs started alive for run, and kills it once the area is done', async () => {
    const root = await withTests({ checkout: { needs: 'sleep 300 & echo $! > server.pid', run: 'kill -0 $(cat server.pid)' } });
    const result = await check(root);
    expect(result.code).toBe(0);
    expect(await gone(pidOf(root, 'server.pid'))).toBe(true);
  }, LIMIT);

  it('keeps the needs of two areas that share it alive until the last of them is done', async () => {
    const needs = 'sleep 300 & echo $! > server.pid';
    const root = await withTests({ checkout: { needs, run: 'kill -0 $(cat server.pid)' }, catalog: { needs, run: 'kill -0 $(cat server.pid) && echo second' } });
    const result = await check(root);
    expect(result.code).toBe(0);
    expect(result.out).toContain('catalog: passed');
    expect(await gone(pidOf(root, 'server.pid'))).toBe(true);
  }, LIMIT);

  it('kills what a run left behind, and does not wait for the output that it holds open', async () => {
    const root = await withTests({ checkout: { run: 'sleep 300 & echo $! > left.pid; echo done' } });
    const result = await check(root);
    expect(result.code).toBe(0);
    expect(await gone(pidOf(root, 'left.pid'))).toBe(true);
  }, LIMIT);

  // The limit counts from the spawn, so a slow shell can be stopped before it started anything.
  // The test starts the limit's clock only when the grandchild exists, and the shell is slow on purpose.
  it('kills a grandchild at the time limit, and says so', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      const root = await withTests({ checkout: { run: 'sleep 1.2; sleep 300 & echo $! > gc.pid; wait' } });
      const running = check(root, undefined, '--timeout', '1');
      const pid = await started(root, 'gc.pid');
      expect(alive(pid)).toBe(true);
      await vi.advanceTimersByTimeAsync(1000);
      const result = await running;
      expect(result.code).toBe(1);
      expect(result.out).toMatch(/was stopped after 1 s/);
      expect(await gone(pid)).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  }, LIMIT);
});

describe('the end of the output', () => {
  it('is cut by size too, keeping the end', async () => {
    const { tail } = await runShell('i=0; while [ $i -lt 5 ]; do printf "%0300d\\n" $i; i=$((i+1)); done; echo THE-END', { cwd: '/', timeoutMs: 10_000 });
    expect(tail.length).toBeLessThanOrEqual(4000);
    expect(tail.endsWith('THE-END')).toBe(true);
    const long = await runShell('i=0; while [ $i -lt 10 ]; do printf "%0900d\\n" $i; i=$((i+1)); done; echo THE-END', { cwd: '/', timeoutMs: 10_000 });
    expect(long.tail.length).toBeLessThanOrEqual(4000);
    expect(long.tail.endsWith('THE-END')).toBe(true);
  }, LIMIT);
});

describe('--timeout', () => {
  it.each(['0', '-1', '1.5', 'abc', '86401', '1e3', ''])('is refused for "%s", and nothing runs', async (value) => {
    const root = await withTests({ checkout: { run: 'touch ran.txt' } });
    const result = await check(root, undefined, '--timeout', value);
    expect(result.code).not.toBe(0);
    expect(result.out).toMatch(/--timeout takes a whole number of seconds, from 1 to 86400/);
    expect(existsSync(join(root, 'ran.txt'))).toBe(false);
  }, LIMIT);

  it('takes the ends of the range', async () => {
    const root = await withTests({ checkout: { run: 'true' } });
    expect((await check(root, undefined, '--timeout', '86400')).code).toBe(0);
    expect((await check(root, undefined, '--timeout', '1')).code).toBe(0);
  }, LIMIT);
});

describe('a signal while a command runs', () => {
  it.each([['SIGINT', 130], ['SIGTERM', 143], ['SIGHUP', 129]])('%s kills the command and what it started, and the CLI exits with %i', async (signal, code) => {
    const root = await withTests({ checkout: { run: 'sleep 300 & echo $! > gc.pid; touch started; wait' } });
    const child = spawn(process.execPath, [CALL, root, 'onboard', 'check'], { stdio: ['ignore', 'pipe', 'pipe'] });
    const exited = new Promise((done) => child.on('exit', (exitCode) => done(exitCode)));
    expect(await until(() => existsSync(join(root, 'started')))).toBe(true);
    child.kill(signal);
    expect(await exited).toBe(code);
    expect(await gone(pidOf(root, 'gc.pid'))).toBe(true);
  }, LIMIT);

  it('leaves no handler behind when the command ends', async () => {
    const root = await withTests({ checkout: { run: 'true' } });
    const before = ['SIGINT', 'SIGTERM', 'SIGHUP'].map((signal) => process.listenerCount(signal));
    await check(root);
    expect(['SIGINT', 'SIGTERM', 'SIGHUP'].map((signal) => process.listenerCount(signal))).toEqual(before);
  }, LIMIT);
});
