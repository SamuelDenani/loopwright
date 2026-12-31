import { describe, it, expect } from 'vitest';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { writeText } from '../../loop/lib/files.mjs';
import { briefOf, dispatch, onboarded } from './brief-support.mjs';

const out = (root, path, ...more) => dispatch(root, briefOf('coder'), '--out', path, ...more);
const elsewhere = () => mkdtempSync(join(tmpdir(), 'lw-out-'));
const leftovers = (dir) => readdirSync(dir, { recursive: true }).filter((name) => String(name).endsWith('.tmp'));
// A write to the repo folder itself leaves its temporary file beside it.
const strays = (root) => readdirSync(dirname(root)).filter((name) => name.startsWith(basename(root)) && name.endsWith('.tmp'));

describe('loop brief --out, that writes a prompt', () => {
  it('writes the prompt to the file, makes the folders, and prints where it is', async () => {
    const root = await onboarded();
    const { code, out: printed } = await out(root, 'prompts/61.md');
    expect(code).toBe(0);
    expect(printed).toBe(join(root, 'prompts/61.md'));
    expect(readFileSync(join(root, 'prompts/61.md'), 'utf8')).toMatch(/^You are Vera/);
  });

  it('may write outside the repo', async () => {
    const root = await onboarded();
    const target = join(elsewhere(), 'prompt.md');
    expect((await out(root, target)).out).toBe(target);
    expect(existsSync(target)).toBe(true);
  });

  it.each([['a tracked file', 'README.md'], ['a file that is not tracked', 'notes.md'], ['a file with the case of its name changed', 'readme.md']])('refuses a file that is already there: %s', async (_, name) => {
    const root = await onboarded({ 'notes.md': 'mine\n' });
    const caseBlind = existsSync(join(root, 'README.MD'));
    const result = await out(root, name);
    expect(result.code).toBe(name === 'readme.md' && !caseBlind ? 0 : 1);
    if (result.code === 1) expect(result.out).toMatch(/already there/);
    expect(readFileSync(join(root, 'notes.md'), 'utf8')).toBe('mine\n');
    expect(readFileSync(join(root, 'README.md'), 'utf8')).toBe('# shop\n');
  });

  it.each([
    ['inside .loopwright/', '.loopwright/prompt.md'],
    ['inside a folder of it that is not there yet', '.loopwright/new/deeper/prompt.md'],
    ['inside it, with another letter case', '.LoopWright/prompt.md'],
    ['inside it, by a path that goes back', 'docs/../.loopwright/prompt.md'],
    ['inside it, through a link', 'link/prompt.md'],
  ])('refuses to write %s', async (_, path) => {
    const root = await onboarded();
    symlinkSync(join(root, '.loopwright'), join(root, 'link'));
    const result = await out(root, path);
    expect(result.code).toBe(1);
    expect(result.out).toMatch(/inside \.loopwright/);
    expect(existsSync(join(root, '.loopwright/prompt.md'))).toBe(false);
    expect(existsSync(join(root, '.loopwright/new'))).toBe(false);
  });
});

describe('loop brief --out, that is not given a file', () => {
  it.each([['no value', ['--out']], ['an empty value', ['--out', '']], ['a value of blanks', ['--out', '  ']], ['a folder of the repo', ['--out', 'src']], ['a folder outside it', ['--out', tmpdir()]]])('exits 2 and writes nothing, with %s', async (_, args) => {
    const root = await onboarded();
    const result = await dispatch(root, briefOf('coder'), ...args);
    expect(result.code).toBe(2);
    expect(result.out).toMatch(/^loop brief: it takes --input/);
    expect([...leftovers(root), ...strays(root)]).toEqual([]);
  });

  it('writes nothing when the brief is refused, and says why and not where', async () => {
    const root = await onboarded();
    const result = await dispatch(root, briefOf('coder', { title: '' }), '--out', 'p.md');
    expect(result.code).toBe(1);
    expect(result.out).toMatch(/^REFUSED brief: /);
    expect(existsSync(join(root, 'p.md'))).toBe(false);
  });

  it('leaves no temporary file when the write fails', () => {
    const dir = elsewhere();
    mkdirSync(join(dir, 'target'));
    writeFileSync(join(dir, 'other'), 'x');
    expect(() => writeText(join(dir, 'target'), 'text')).toThrow();
    expect(leftovers(dir)).toEqual([]);
  });
});
