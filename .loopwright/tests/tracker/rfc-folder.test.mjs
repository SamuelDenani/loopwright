import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, mkdirSync, rmSync, readFileSync, writeFileSync, existsSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { TrackerError } from '../../tracker/lib/errors.mjs';
import {
  slugOf, checkSlug, writeRfc, addTask, setLanding, setMirror,
} from '../../tracker/lib/rfc-folder.mjs';

let root;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'rfc-folder-'));
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

const rfc = (extra = {}) => ({ card: 't-1', title: 'My RFC', original: 'old', text: 'new', ...extra });
const read = (...parts) => readFileSync(join(root, 'docs', 'rfcs', ...parts), 'utf8');
const readIndex = (slug) => JSON.parse(read(slug, 'index.json'));
const failure = (fn) => { try { fn(); } catch (e) { return e; } };

describe('slugOf and checkSlug', () => {
  it.each([
    ['My RFC: Board & Tasks!', 'my-rfc-board-tasks'],
    ['Integração com o Agentistics', 'integracao-com-o-agentistics'],
    ['../../etc/passwd', 'etc-passwd'],
    ['a/b\\c', 'a-b-c'],
    ['   ', 'rfc'],
    ['日本語', 'rfc'],
    ['x'.repeat(80), 'x'.repeat(50)],
    [`${'ab-'.repeat(17)}cd`, `${'ab-'.repeat(16)}ab`],
    [`${'x'.repeat(49)} y`, 'x'.repeat(49)],
  ])('%s becomes %s', (title, slug) => {
    expect(slugOf(title)).toBe(slug);
  });

  it('uses the fallback it is given', () => {
    expect(slugOf('???', 'task')).toBe('task');
  });

  it.each(['a', 'my-rfc', 'a1-b2'])('accepts the slug %s', (slug) => expect(checkSlug(slug)).toBe(slug));

  it.each(['', '../x', 'a/b', 'A', '-a', 'a-', 'a--b', 'x'.repeat(51), 'é', undefined])('refuses the slug %s with code 2', (slug) => {
    const error = failure(() => checkSlug(slug));
    expect([error instanceof TrackerError, error.code]).toEqual([true, 2]);
    expect(error.message).toContain('--slug');
  });
});

describe('writeRfc', () => {
  it('creates the folder with original, text and an index that has no status', () => {
    const { slug } = writeRfc(root, rfc());
    expect(slug).toBe('my-rfc');
    expect([read(slug, 'original.md'), read(slug, 'rfc.md')]).toEqual(['old', 'new']);
    expect(readIndex(slug)).toEqual({ card: 't-1', title: 'My RFC', tasks: [] });
  });

  it('keeps original.md on a second write, and the tasks in the index', () => {
    writeRfc(root, rfc());
    addTask(root, 'my-rfc', { ref: 's-1', title: 'One', text: 'x' });
    writeRfc(root, rfc({ original: 'ignored', text: 'newer' }));
    expect([read('my-rfc', 'original.md'), read('my-rfc', 'rfc.md')]).toEqual(['old', 'newer']);
    expect(readIndex('my-rfc').tasks).toHaveLength(1);
  });

  it('keeps using the folder of the card even when the title changed', () => {
    writeRfc(root, rfc());
    const { slug } = writeRfc(root, rfc({ title: 'A completely new title' }));
    expect([slug, readdirSync(join(root, 'docs', 'rfcs'))]).toEqual(['my-rfc', ['my-rfc']]);
    expect(readIndex('my-rfc').title).toBe('A completely new title');
  });

});

describe('writeRfc refusals', () => {
  it('refuses a --slug that is not the folder the card already has, naming that folder', () => {
    writeRfc(root, rfc());
    const error = failure(() => writeRfc(root, rfc({ slug: 'other' })));
    expect([error.code, error.message.includes('docs/rfcs/my-rfc')]).toEqual([1, true]);
    expect(readdirSync(join(root, 'docs', 'rfcs'))).toEqual(['my-rfc']);
    expect(writeRfc(root, rfc({ slug: 'my-rfc' })).slug).toBe('my-rfc');
  });

  it('refuses a folder that belongs to another card and asks for --slug', () => {
    writeRfc(root, rfc());
    const error = failure(() => writeRfc(root, rfc({ card: 't-2' })));
    expect([error.code, error.message.includes('--slug')]).toEqual([1, true]);
    expect(readIndex('my-rfc').card).toBe('t-1');
    expect(writeRfc(root, rfc({ card: 't-2', slug: 'second' })).slug).toBe('second');
  });

  it('refuses a folder that is not ours, and a bad --slug', () => {
    mkdirSync(join(root, 'docs', 'rfcs', 'my-rfc'), { recursive: true });
    writeFileSync(join(root, 'docs', 'rfcs', 'my-rfc', 'rfc.md'), 'someone else');
    expect(failure(() => writeRfc(root, rfc())).code).toBe(1);
    expect(read('my-rfc', 'rfc.md')).toBe('someone else');
    expect(failure(() => writeRfc(root, rfc({ slug: '../x' }))).code).toBe(2);
  });

});

describe('writeRfc and the places it may write', () => {
  it('stays inside docs/rfcs for any title', () => {
    for (const title of ['../../x', '/abs/path', 'a/../../b']) {
      const { slug } = writeRfc(root, rfc({ card: title, title }));
      expect(existsSync(join(root, 'docs', 'rfcs', slug, 'index.json'))).toBe(true);
    }
    expect(readdirSync(root)).toEqual(['docs']);
    expect(readdirSync(join(root, 'docs'))).toEqual(['rfcs']);
  });
});

describe('addTask and setLanding', () => {
  beforeEach(() => writeRfc(root, rfc()));

  it('numbers files in order and records the entries', () => {
    addTask(root, 'my-rfc', { ref: 's-1', title: 'First step', text: 'one', labels: ['ops'] });
    addTask(root, 'my-rfc', { ref: 's-2', title: 'Second step', text: 'two', blockedBy: ['s-1'] });
    expect(readIndex('my-rfc').tasks).toEqual([
      { ref: 's-1', title: 'First step', file: 'tasks/01-first-step.md', blockedBy: [], labels: ['ops'] },
      { ref: 's-2', title: 'Second step', file: 'tasks/02-second-step.md', blockedBy: ['s-1'], labels: [] },
    ]);
    expect([read('my-rfc', 'tasks', '01-first-step.md'), read('my-rfc', 'tasks', '02-second-step.md')]).toEqual(['one', 'two']);
  });

  it('is safe to repeat: the same ref rewrites its file and entry', () => {
    addTask(root, 'my-rfc', { ref: 's-1', title: 'First', text: 'one' });
    addTask(root, 'my-rfc', { ref: 's-1', title: 'First', text: 'again', blockedBy: ['s-9'] });
    const { tasks } = readIndex('my-rfc');
    expect(tasks).toHaveLength(1);
    expect(tasks[0].blockedBy).toEqual(['s-9']);
    expect(read('my-rfc', 'tasks', '01-first.md')).toBe('again');
    expect(readdirSync(join(root, 'docs', 'rfcs', 'my-rfc', 'tasks'))).toHaveLength(1);
  });

  it('rewrites only its own entry among several, and numbers after a file that has no number', () => {
    const dir = join(root, 'docs', 'rfcs', 'my-rfc');
    const index = readIndex('my-rfc');
    index.tasks.push({ ref: 's-0', title: 'Old', file: 'tasks/free.md', blockedBy: [], labels: [] });
    writeFileSync(join(dir, 'index.json'), JSON.stringify(index));
    addTask(root, 'my-rfc', { ref: 's-1', title: 'New', text: 'a' });
    addTask(root, 'my-rfc', { ref: 's-0', title: 'Old renamed', text: 'b' });
    expect(readIndex('my-rfc').tasks.map((t) => [t.ref, t.file, t.title])).toEqual([
      ['s-0', 'tasks/free.md', 'Old renamed'],
      ['s-1', 'tasks/01-new.md', 'New'],
    ]);
  });

});

describe('the landing piece and missing folders', () => {
  beforeEach(() => writeRfc(root, rfc()));

  it('gives a title with no letters a usable file name', () => {
    addTask(root, 'my-rfc', { ref: 's-1', title: '../..', text: 'x' });
    expect(readIndex('my-rfc').tasks[0].file).toBe('tasks/01-task.md');
  });

  it('records the landing piece and keeps it when the RFC is written again', () => {
    setLanding(root, 'my-rfc', 's-land');
    writeRfc(root, rfc({ text: 'newer' }));
    expect(readIndex('my-rfc').landing).toBe('s-land');
  });

  it('refuses a folder that does not exist', () => {
    expect(failure(() => addTask(root, 'nope', { ref: 's-1', title: 'x', text: 'x' })).code).toBe(1);
  });
});

describe('saving keeps the index as it was', () => {
  const canonical = {
    card: 't-1', title: 'My RFC', landing: 's-land',
    tasks: [
      { ref: 's-1', title: 'One', file: 'tasks/01-one.md', blockedBy: [], labels: ['ops'] },
      { ref: 's-2', title: 'Two', file: 'tasks/02-two.md', blockedBy: ['s-1'], labels: [] },
    ],
  };
  const file = () => join(root, 'docs', 'rfcs', 'my-rfc', 'index.json');
  beforeEach(() => {
    mkdirSync(join(root, 'docs', 'rfcs', 'my-rfc'), { recursive: true });
    writeFileSync(file(), `${JSON.stringify(canonical, null, 2)}\n`);
  });

  it.each([
    ['writeRfc', () => writeRfc(root, rfc())],
    ['addTask', () => addTask(root, 'my-rfc', { ref: 's-2', title: 'Two', text: 'x', blockedBy: ['s-1'], labels: [] })],
    ['setLanding', () => setLanding(root, 'my-rfc', 's-land')],
  ])('%s leaves a folder without the new fields byte for byte', (_name, save) => {
    const before = readFileSync(file(), 'utf8');
    save();
    expect(readFileSync(file(), 'utf8')).toBe(before);
  });
});

describe('the mirror fields survive every save', () => {
  const RFC_KEYS = ['card', 'title', 'issues', 'issue', 'upstream', 'landing', 'tasks'];
  const TASK_KEYS = ['ref', 'issues', 'issue', 'upstream', 'title', 'file', 'blockedBy', 'labels'];
  const mirror = (n) => ({ issue: String(n), issues: 'o/r', upstream: `a/b#${n + 1}` });
  beforeEach(() => {
    writeRfc(root, rfc());
    addTask(root, 'my-rfc', { ref: 's-1', title: 'One', text: 'x' });
    setMirror(root, 'my-rfc', null, { issues: 'o/r', issue: '41', upstream: 'a/b#7' });
    setMirror(root, 'my-rfc', 's-1', { issue: '42', issues: 'o/r', upstream: 'a/b#8' });
  });

  const intact = () => {
    const index = readIndex('my-rfc');
    expect(Object.keys(index)).toEqual(RFC_KEYS.filter((k) => k in index));
    expect(index).toMatchObject({ issues: 'o/r', issue: '41', upstream: 'a/b#7' });
    expect(index.tasks[0]).toMatchObject({ issues: 'o/r', issue: '42', upstream: 'a/b#8' });
    expect(Object.keys(index.tasks[0])).toEqual(TASK_KEYS);
    return index;
  };

  it('starts in the canonical order', () => {
    expect(Object.keys(intact())).toEqual(['card', 'title', 'issues', 'issue', 'upstream', 'tasks']);
  });

  it('writeRfc keeps them', () => {
    writeRfc(root, rfc({ text: 'newer' }));
    expect(intact().tasks).toHaveLength(1);
  });

  it('addTask keeps them, on a repeat and on a new ref', () => {
    addTask(root, 'my-rfc', { ref: 's-1', title: 'One', text: 'again', labels: ['x'] });
    intact();
    addTask(root, 'my-rfc', { ref: 's-2', title: 'Two', text: 'y' });
    expect(intact().tasks).toHaveLength(2);
  });

  it('setLanding keeps them', () => {
    setLanding(root, 'my-rfc', 's-land');
    expect(Object.keys(intact())).toEqual(RFC_KEYS);
  });

  it('setMirror on a second task merges into that task only', () => {
    addTask(root, 'my-rfc', { ref: 's-2', title: 'Two', text: 'y' });
    setMirror(root, 'my-rfc', 's-2', mirror(50));
    const { tasks } = intact();
    expect(tasks[1]).toMatchObject(mirror(50));
    expect(Object.keys(tasks[1])).toEqual(TASK_KEYS);
  });

  it('refuses a wrong shape with exit 2 naming the field, and an unknown ref with exit 1', () => {
    const bad = failure(() => setMirror(root, 'my-rfc', null, { issue: 'x' }));
    expect(bad.code).toBe(2);
    expect(bad.message).toContain('issue');
    expect(failure(() => setMirror(root, 'my-rfc', 's-9', mirror(1))).code).toBe(1);
    intact();
  });
});
