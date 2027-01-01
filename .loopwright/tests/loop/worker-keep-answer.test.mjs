import { describe, it, expect, afterEach } from 'vitest';
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { keepAnswer } from '../../loop/lib/worker/keep-answer.mjs';

const MODULE = pathToFileURL(join(import.meta.dirname, '../../loop/lib/worker/keep-answer.mjs')).href;
const dirs = [];
const tmp = () => {
  dirs.push(mkdtempSync(join(tmpdir(), 'keep-answer-')));
  return dirs.at(-1);
};
afterEach(() => dirs.splice(0).forEach((dir) => rmSync(dir, { recursive: true, force: true })));

// A process that waits for the start file, so that all of them write in the same moment, and prints what keepAnswer said.
const writer = (path, textFile, start) => new Promise((resolve, reject) => {
  const code = `import { existsSync, readFileSync } from 'node:fs'; import { keepAnswer } from ${JSON.stringify(MODULE)};
    while (!existsSync(${JSON.stringify(start)}));
    console.log(keepAnswer(${JSON.stringify(path)}, readFileSync(${JSON.stringify(textFile)}, 'utf8')));`;
  const child = spawn(process.execPath, ['--input-type=module', '-e', code], { stdio: ['ignore', 'pipe', 'inherit'] });
  let out = '';
  child.stdout.on('data', (chunk) => { out += chunk; });
  child.on('error', reject);
  child.on('close', (status) => (status === 0 ? resolve(out.trim()) : reject(new Error(`exit ${status}`))));
});

describe('keeping an answer', () => {
  it('writes the text whole at the path, and makes the folder', () => {
    const path = join(tmp(), 'run', 'd14', 'answer.md');
    expect(keepAnswer(path, 'The answer.\n')).toBe(true);
    expect(readFileSync(path, 'utf8')).toBe('The answer.\n');
  });

  it('refuses a second one, and leaves the first whole', () => {
    const path = join(tmp(), 'answer.md');
    keepAnswer(path, 'first');
    expect(keepAnswer(path, 'second')).toBe(false);
    expect(readFileSync(path, 'utf8')).toBe('first');
  });

  it('leaves nothing beside the answer', () => {
    const dir = tmp();
    keepAnswer(join(dir, 'answer.md'), 'first');
    keepAnswer(join(dir, 'answer.md'), 'second');
    expect(readdirSync(dir)).toEqual(['answer.md']);
  });

  it('throws what went wrong when it cannot write, and not for a file that is there', () => {
    const dir = tmp();
    writeFileSync(join(dir, 'blocker'), 'a file where a folder should be');
    expect(() => keepAnswer(join(dir, 'blocker', 'answer.md'), 'x')).toThrow();
  });
});

describe('keeping an answer that cannot be written', () => {
  it('leaves nothing behind when the write fails half way, as on a full disk', () => {
    const dir = tmp();
    // The shell limits the size of a file to 2 KB (4 blocks of 512 bytes): the write of a longer one fails with EFBIG after the file is made.
    const code = `import { keepAnswer } from ${JSON.stringify(MODULE)};
      try { keepAnswer(${JSON.stringify(join(dir, 'answer.md'))}, 'x'.repeat(100000)); } catch (error) { console.log(error.code); }`;
    const { stdout } = spawnSync('sh', ['-c', 'ulimit -f 4; exec "$0" --input-type=module -e "$1"', process.execPath, code], { encoding: 'utf8' });
    expect(stdout.trim()).toBe('EFBIG');
    expect(readdirSync(dir)).toEqual([]);
  });

  it('leaves one whole file when six processes write at the same time', async () => {
    const dir = tmp();
    const path = join(dir, 'answer.md');
    const start = join(dir, 'start');
    const texts = Array.from({ length: 6 }, (_, at) => `${String(at).repeat(1_000_000)}\n`);
    const runs = texts.map((text, at) => {
      writeFileSync(join(dir, `text-${at}`), text);
      return writer(path, join(dir, `text-${at}`), start);
    });
    await new Promise((resolve) => setTimeout(resolve, 500));
    writeFileSync(start, '');
    const said = await Promise.all(runs);
    expect(said.filter((one) => one === 'true')).toHaveLength(1);
    expect(texts).toContain(readFileSync(path, 'utf8'));
    expect(readdirSync(dir).filter((name) => !name.startsWith('text-')).sort()).toEqual(['answer.md', 'start']);
  }, 30_000);
});
