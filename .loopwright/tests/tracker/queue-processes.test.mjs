import { describe, it, expect, afterEach } from 'vitest';
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { queueFile } from '../../tracker/lib/queue.mjs';
import { exec } from '../../tracker/lib/context.mjs';
import { cleanup, makeCtx } from './ctx.mjs';

afterEach(cleanup);

const WORKER = join(import.meta.dirname, 'queue-worker.mjs');
const PROCESSES = 8;

// A folder that is a git clone of o/r, and a home of its own: the real machine never leaks in.
function machine() {
  const { root, home } = makeCtx();
  execFileSync('git', ['init', '-q'], { cwd: root });
  execFileSync('git', ['remote', 'add', 'origin', 'https://github.com/o/r.git'], { cwd: root });
  return { root, home, file: queueFile({ root, home, exec }) };
}

const run = (options) => new Promise((resolve) => {
  const child = spawn(process.execPath, [WORKER, JSON.stringify(options)], { stdio: ['ignore', 'ignore', 'pipe'], env: { PATH: process.env.PATH } });
  let stderr = '';
  child.stderr.on('data', (chunk) => { stderr += chunk; });
  child.on('exit', (code) => resolve({ code, stderr }));
});

const runAll = (here, mode, extra) => Promise.all(Array.from({ length: PROCESSES }, (_, worker) => run({ mode, ...here, worker, ...extra })));
const linesOf = (path) => (existsSync(path) ? readFileSync(path, 'utf8').split('\n').filter(Boolean) : []);

describe('the queue between real processes (A4)', () => {
  it('several processes queueing long entries at once lose no line and cut none, and each one keeps its own order', async () => {
    const here = machine();
    const done = await runAll(here, 'append', { count: 6, size: 6000 });
    expect(done.map((one) => [one.code, one.stderr])).toEqual(Array(PROCESSES).fill([0, '']));
    const entries = linesOf(here.file).map((line) => JSON.parse(line));
    expect(entries.length).toBe(PROCESSES * 6);
    for (let worker = 0; worker < PROCESSES; worker += 1) {
      expect(entries.filter((one) => one.ref === `s-${worker}`).map((one) => one.args.i)).toEqual([0, 1, 2, 3, 4, 5]);
    }
    expect(existsSync(`${here.file}.lock`)).toBe(false);
  });

  it('never has two processes inside the lock at once, also when the lock was left behind by a dead process that all of them try to take over', async () => {
    const here = machine();
    const gone = spawn(process.execPath, ['-e', '']);
    await new Promise((resolve) => gone.on('exit', resolve));
    mkdirSync(dirname(here.file), { recursive: true });
    writeFileSync(`${here.file}.lock`, `${gone.pid}\n`);
    const done = await runAll(here, 'exclusive', { count: 3 });
    expect(done.map((one) => [one.code, one.stderr])).toEqual(Array(PROCESSES).fill([0, '']));
    expect([linesOf(join(here.home, 'overlaps')), linesOf(join(here.home, 'sections')).length]).toEqual([[], PROCESSES * 3]);
    expect(existsSync(`${here.file}.lock`)).toBe(false);
  });
});
