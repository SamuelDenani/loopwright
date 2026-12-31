import { describe, it, expect, afterEach } from 'vitest';
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { queueFile } from '../../tracker/lib/queue.mjs';
import { exec } from '../../tracker/lib/context.mjs';
import { boardCtx, rfcWithTasks } from './board-ctx.mjs';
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
const readIfThere = (path) => {
  try {
    return readFileSync(path, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
};
const linesOf = (path) => (existsSync(path) ? readFileSync(path, 'utf8').split('\n').filter(Boolean) : []);

describe('a lock between real processes', () => {
  it('is never seen empty while processes take and release it, since it is born whole', async () => {
    const here = machine();
    mkdirSync(dirname(here.file), { recursive: true });
    const running = runAll(here, 'exclusive', { count: 25 });
    let empty = 0;
    let reads = 0;
    for (let again = true; again;) {
      again = await Promise.race([running.then(() => false), new Promise((resolve) => setImmediate(() => resolve(true)))]);
      const text = readIfThere(`${here.file}.lock`);
      if (text !== null) reads += 1;
      if (text === '') empty += 1;
    }
    expect([empty, reads > 0]).toEqual([0, true]);
  });
});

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

  it('several tracker commands run for real, with the board down, queue every comment, whole, in the order each process gave them', async () => {
    const board = await boardCtx();
    const { tasks } = await rfcWithTasks(board, 'One');
    await board.fake.stop();
    const here = { root: board.ctx.root, home: board.ctx.home };
    const done = await runAll(here, 'cli', { count: 4, size: 3000, ref: tasks[0] });
    expect(done.map((one) => [one.code, one.stderr])).toEqual(Array(PROCESSES).fill([0, '']));
    const entries = linesOf(queueFile(board.ctx)).map((line) => JSON.parse(line));
    expect(entries.length).toBe(PROCESSES * 4);
    for (let worker = 0; worker < PROCESSES; worker += 1) {
      const mine = entries.filter((one) => one.args.body.endsWith(` ${worker}-${one.args.body.split('-').at(-1)}`));
      expect(mine.map((one) => one.args.body.split(' ').at(-1))).toEqual([0, 1, 2, 3].map((i) => `${worker}-${i}`));
    }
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
