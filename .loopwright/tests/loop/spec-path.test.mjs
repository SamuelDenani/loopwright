import { beforeAll, describe, it, expect } from 'vitest';
import { judgeDiff } from '../../loop/lib/ledger/diff-judge.mjs';
import { isSpecOf, specOf } from '../../loop/lib/ledger/spec.mjs';
import { AGENTS, SKILLS, read } from '../skills-support.mjs';
import { SLOW, warm } from './ledger-support.mjs';
import { CHECKOUT, commit, coded, ready, reviewed, taskShop } from './ready-support.mjs';
import { git, writeFiles } from './support.mjs';
import { paths, repoWith, taskOf, tasksEvent, writeLedgers } from './next-support.mjs';

beforeAll(warm, SLOW);

describe('the spec of a task', () => {
  it('is docs/specs/issue-<N>.md with its own number, and no other file is it', () => {
    expect(specOf(61)).toBe('docs/specs/issue-61.md');
    expect(isSpecOf(61, 'docs/specs/issue-61.md')).toBe(true);
    for (const file of ['docs/specs/issue-62.md', 'docs/specs/issue-610.md', 'docs/specs/issue-61.md.bak', 'docs/specs/notes.md', 'x/docs/specs/issue-61.md']) expect(isSpecOf(61, file)).toBe(false);
  });

  it('is named the same in every skill, agent and doc of the loop that names a spec', () => {
    const files = [...SKILLS, ...AGENTS, 'docs/loopwright/loop-harness.md'];
    const named = files.flatMap((file) => [...read(file).matchAll(/docs\/specs\/[^\s`)'",;]*/g)].map(([path]) => [file, path]));
    expect(named.length).toBeGreaterThan(4);
    expect(named.filter(([, path]) => path.replace(/\.$/, '') !== specOf('<N>'))).toEqual([]);
  });
});

describe('a real diff in loop paths --diff', () => {
  const judge = (extra) => judgeDiff({ id: 62, changed: [], paths: ['src/own/**'], shared: [], others: [], forces: [], baseChanged: [], ...extra });

  it('does not list the spec of the task as outside, and lists the spec of another task', () => {
    const changed = ['src/own/a.ts', 'docs/specs/issue-62.md', 'docs/specs/issue-63.md'];
    expect(judge({ changed }).outside).toEqual(['docs/specs/issue-63.md']);
  });

  it('does not collide on its own spec with a task that has no paths, and does on a spec of another task', () => {
    const others = [{ rfc: 12, id: 61, status: 'running', paths: [], sharedChanged: [] }];
    expect(judge({ changed: ['docs/specs/issue-62.md'], others }).collisions).toEqual([]);
    expect(judge({ changed: ['docs/specs/issue-63.md'], others }).collisions).toHaveLength(1);
  });

  it('says the same on a repo with a branch, a command that sees it', async () => {
    const root = repoWith({ files: { 'src/own/base.ts': 'a' } });
    git(root, 'checkout', '-q', '-b', 'task/62');
    writeFiles(root, { 'src/own/ok.ts': 'k', 'docs/specs/issue-62.md': 's', 'docs/specs/issue-63.md': 't' });
    git(root, 'add', '-A');
    git(root, 'commit', '-q', '-m', 'work');
    writeLedgers(root, { 12: [tasksEvent([taskOf(62, { paths: ['src/own/**'] })])] });
    const { code, out: text } = await paths(root, '--task', '62', '--diff');
    expect(code).toBe(0);
    expect(text).toContain('Outside what #62 declared:\n  docs/specs/issue-63.md\n');
    expect(text).not.toContain('issue-62.md');
  });
});

describe('loop ready', () => {
  it('asks no review of the area of the spec of the task, and the review of the area of the work is enough', async () => {
    const root = await taskShop();
    commit(root, { ...CHECKOUT, 'docs/specs/issue-61.md': 'The plan.\n' });
    await reviewed(root, await coded(root));
    const { code, out: text } = await ready(root);
    expect(text).toMatch(/^ready: task #61 on [0-9a-f]{7}, every criterion met by the branch reviews of checkout \(d2\)$/);
    expect(code).toBe(0);
  });

  it('keeps asking for the area of any other file under docs/specs', async () => {
    const root = await taskShop();
    commit(root, { ...CHECKOUT, 'docs/specs/issue-61.md': 'The plan.\n', 'docs/specs/issue-62.md': 'Another plan.\n' });
    await reviewed(root, await coded(root));
    const { code, out: text } = await ready(root);
    expect(code).toBe(1);
    expect(text).toContain('REFUSED ready: area rest has no branch review, and the diff touches it (docs/specs/issue-62.md)');
  });

  it('is not ready when the only change is its spec, with no review of any area', async () => {
    const root = await taskShop();
    commit(root, { 'docs/specs/issue-61.md': 'The plan.\n' });
    await coded(root);
    expect((await ready(root)).out).toContain('criterion A1 is not answered');
  });
});
