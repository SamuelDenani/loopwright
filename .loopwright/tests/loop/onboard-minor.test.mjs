/** What the real runs of /onboard showed in the CLI: what rest holds in a host and where the layer is written, and what a persona may cite. */
import { describe, it, expect, vi } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { checkEvidence } from '../../loop/lib/evidence.mjs';
import { pathProblems } from '../../loop/lib/persona-paths.mjs';
import { SHIPPED, restOf } from '../../loop/lib/rest-files.mjs';
import { guarded, killGroup, runShell } from '../../loop/lib/shell-run.mjs';
import { knownFiles, trackedFiles } from '../../loop/lib/tracked.mjs';
import { answerAll, onboard, report, reportOf, shop, status } from './onboard-support.mjs';
import { check, personaOf, send, withTests } from './personas-support.mjs';
import { makeRepo } from './support.mjs';

const REPO = resolve(import.meta.dirname, '../../..');
const MINE = { '.claude/agents/mine.md': 'x\n', 'tools/run.sh': 'x\n', 'README.md': 'x\n', 'setup.sh': 'x\n', '.githooks/pre-push': 'x\n', '.github/workflows/ci.yml': 'x\n', 'install.sh': 'x\n' };
const LAYER = { '.claude/agents/coder.md': 'x\n', '.claude/skills/onboard/SKILL.md': 'x\n', '.loopwright/loop/x.mjs': 'x\n', 'docs/loopwright/a.md': 'x\n' };
const HERE = { '.loopwright/config.json': { sources: { roots: ['.loopwright/scripts', '.loopwright/loop'] }, collectors: { tests: { adapter: 'vitest' } } } };
const GATE = { '.loopwright/config.json': { sources: { roots: ['src'] }, collectors: { tests: { adapter: 'vitest' } } } };

describe('what rest holds', () => {
  const filesOf = (root) => restOf(root, { areas: [] }).files;
  const HOST = ['.claude/agents/mine.md', '.github/workflows/ci.yml', '.githooks/pre-push', 'README.md', 'install.sh', 'setup.sh', 'tools/run.sh'].sort();

  it.each([['with no gate', {}], ['with a gate', GATE]])('in a host, hides only what the layer ships, and shows the files of its own, an install.sh among them, %s', (_, config) => {
    expect(filesOf(makeRepo({ ...MINE, ...LAYER, ...config }))).toEqual(expect.arrayContaining(HOST));
    expect(filesOf(makeRepo({ ...MINE, ...LAYER, ...config }))).toHaveLength(HOST.length);
  });

  it('where the layer is written, which the roots of the config say, hides none of it', () => {
    const files = filesOf(makeRepo({ ...MINE, ...LAYER, ...HERE }));
    expect(files).toEqual(expect.arrayContaining(['.claude/agents/coder.md', 'docs/loopwright/a.md', '.loopwright/loop/x.mjs']));
  });

  it('knows every agent and skill that the layer ships', () => {
    const shipped = execFileSync('git', ['ls-files', '.claude'], { cwd: REPO, encoding: 'utf8' }).split('\n').filter(Boolean);
    expect([...SHIPPED].sort()).toEqual(shipped.sort());
  });
});

describe('the keys that commands names', () => {
  it('are the usual ones, and others are fine', async () => {
    const root = shop();
    await onboard(root, ['start']);
    for (const [key, value] of Object.entries({ areas: { areas: [{ id: 'checkout', paths: ['src/checkout/**'] }], rest: true }, product: '', never: [], offLimits: [], replacing: [] })) await onboard(root, ['answer', key, '--input', '-'], value);
    const { next } = await status(root);
    expect(next.key).toBe('commands');
    for (const key of ['test', 'lint', 'build', 'typecheck']) expect(next.expects).toContain(key);
    expect(next.expects).toMatch(/others are fine/);
  });
});

describe('a path that a persona may not cite', () => {
  const root = makeRepo({ 'a/b.go': 'package a\n', 'go.mod': 'module m\n', '.gitignore': 'out/\n' });
  mkdirSync(join(root, 'out'));
  writeFileSync(join(root, 'out/r.json'), '{}\n');
  const tracked = knownFiles(root);
  const problems = (text) => pathProblems(text, { root, tracked });

  it('is told that git ignores the file, and not that it does not exist', () => {
    expect(problems('See out/r.json.')).toEqual([expect.stringMatching(/ignored by git/)]);
    expect(problems('See out/r.json:1.')).toEqual([expect.stringMatching(/ignored by git/)]);
    expect(problems('See a/gone.go.')).toEqual([expect.stringMatching(/does not exist/)]);
  });

  it('is told to write it without .. when it stays inside the repo, and to write it from the root when it climbs out', () => {
    expect(problems('See a/../go.mod.')).toEqual([expect.stringMatching(/write it without \.\./)]);
    expect(problems('See ../go.mod.')).toEqual([expect.stringMatching(/from the root of the repo/)]);
  });

  it('is told so for a path of the system, which nobody can cite', () => {
    expect(problems('See /tmp/out/report.json.')).toEqual([expect.stringMatching(/outside the repo/)]);
  });

  it('may start with a host, as an import path does, and may hold what looks like a placeholder but is not', () => {
    expect(problems('It imports github.com/acme/shop/a/b.go, a List<string> and <head>.')).toEqual([]);
  });

  it('is gone when a tracked file was deleted from the disk', () => {
    const gone = makeRepo({ 'x/y.go': 'package x\n' });
    rmSync(join(gone, 'x/y.go'));
    expect(pathProblems('See x/y.go.', { root: gone, tracked: knownFiles(gone) })).toEqual([expect.stringMatching(/does not exist/)]);
    expect(checkEvidence(gone, new Set(trackedFiles(gone)), 'x/y.go:1').error).toMatch(/cannot be read/);
  });
});

describe('a persona with a type or a tag in it', () => {
  it('is not taken for a placeholder', async () => {
    const root = await withTests({});
    expect((await send(root, personaOf(root, 'checkout', 'reviewer', 'It holds a List<string> and a <head>.'))).code).toBe(0);
  });
});

describe('a map that lost an area', () => {
  it('shows no contradiction of it', async () => {
    const root = shop();
    await answerAll(root);
    await report(root, reportOf('catalog', { contradicts: ['Gone soon.'] }));
    expect((await status(root)).contradicts).toEqual({ catalog: ['Gone soon.'] });
    await onboard(root, ['answer', 'areas', '--input', '-'], { areas: [{ id: 'checkout', paths: ['src/checkout/**'] }], rest: true });
    expect((await status(root)).contradicts).toEqual({});
  });
});

describe('a command that cannot start', () => {
  it('gives an exit code and says why, and throws nothing, when the folder is not there', async () => {
    const result = await runShell('true', { cwd: join(REPO, 'nowhere-at-all'), timeoutMs: 5000 });
    expect(result.code).toBe(127);
    expect(result.tail).not.toBe('');
  });

  it('does not make a guarded run throw either, whose end kills every group it knows', async () => {
    const result = await guarded(() => runShell('true', { cwd: join(REPO, 'nowhere-at-all'), timeoutMs: 5000 }));
    expect(result.code).toBe(127);
  });

  it('is not killed twice: the second call leaves the group alone', async () => {
    const result = await runShell('true', { cwd: REPO, timeoutMs: 5000 });
    const kill = vi.spyOn(process, 'kill').mockImplementation(() => true);
    killGroup(result.group);
    killGroup(result.group);
    expect(kill).toHaveBeenCalledTimes(1);
    kill.mockRestore();
  });
});

describe('what check kills after each area', () => {
  it('kills what the needs of one area started before the next area runs', async () => {
    const root = await withTests({ checkout: { needs: 'sleep 300 & echo $! > a.pid', run: 'kill -0 $(cat a.pid)' }, catalog: { run: 'for i in 1 2 3 4 5 6 7 8 9 10; do kill -0 $(cat a.pid) 2>/dev/null || exit 0; sleep 0.3; done; exit 1' } });
    expect((await check(root)).code).toBe(0);
  }, 30_000);
});
