import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { findByCard, findByPiece, findByIssue, writeRfc, addTask, setLanding, setMirror, readText } from '../../tracker/lib/rfc-folder.mjs';

let root;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'rfc-find-'));
  writeRfc(root, { card: 't-1', title: 'One', original: 'o1', text: 'text one' });
  addTask(root, 'one', { ref: 's-1', title: 'Step', text: 'step text' });
  setLanding(root, 'one', 's-land');
  writeRfc(root, { card: 't-2', title: 'Two', original: 'o2', text: 'text two' });
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

const rfcs = (...parts) => join(root, 'docs', 'rfcs', ...parts);
const failure = (fn) => { try { fn(); } catch (e) { return e; } };

describe('finding a folder', () => {
  it('finds it by card, by task piece and by landing piece, and says null otherwise', () => {
    expect(findByCard(root, 't-2').slug).toBe('two');
    expect(findByPiece(root, 's-1')).toMatchObject({ slug: 'one', task: { ref: 's-1' } });
    expect(findByPiece(root, 's-land')).toMatchObject({ slug: 'one', task: null });
    expect([findByCard(root, 't-9'), findByPiece(root, 's-9'), findByCard(join(root, 'empty'), 't-1')]).toEqual([null, null, null]);
  });

  it('skips a folder without index.json, a file, and a folder whose name is not a slug', () => {
    mkdirSync(rfcs('stray'));
    mkdirSync(rfcs('Not A Slug'));
    writeFileSync(rfcs('file.txt'), 'x');
    expect(findByCard(root, 't-1').slug).toBe('one');
  });

  it('does not follow a link out of docs/rfcs', () => {
    const outside = mkdtempSync(join(tmpdir(), 'rfc-outside-'));
    writeFileSync(join(outside, 'index.json'), JSON.stringify({ card: 't-evil', title: 'x', tasks: [] }));
    symlinkSync(outside, rfcs('link'));
    expect(findByCard(root, 't-evil')).toBeNull();
    rmSync(outside, { recursive: true, force: true });
  });

  const damaged = [
    ['not JSON', 'nope'],
    ['not an object', '[]'],
    ['no card', '{"title":"x","tasks":[]}'],
    ['no tasks list', '{"card":"t-1","title":"x"}'],
    ['a task that is not an object', '{"card":"t-1","title":"x","tasks":[1]}'],
    ['a landing that is not text', '{"card":"t-1","title":"x","tasks":[],"landing":3}'],
    ['blockers that are not text', '{"card":"t-1","title":"x","tasks":[{"ref":"s-1","title":"a","file":"tasks/01-a.md","blockedBy":[1],"labels":[]}]}'],
    ['labels that are not a list', '{"card":"t-1","title":"x","tasks":[{"ref":"s-1","title":"a","file":"tasks/01-a.md","blockedBy":[],"labels":"ops"}]}'],
    ...['../../x.md', '/etc/passwd', 'tasks/../x.md', 'tasks/a/b.md', 'tasks/.md', 'tasks/A.md', 'rfc.md', 'tasks/01-a.txt'].map((file) => [
      `the file ${file}`,
      JSON.stringify({ card: 't-1', title: 'x', tasks: [{ ref: 's-1', title: 'a', file, blockedBy: [], labels: [] }] }),
    ]),
  ];
  it.each(damaged)('refuses an index with %s, naming the file', (_name, content) => {
    writeFileSync(rfcs('one', 'index.json'), content);
    const error = failure(() => findByCard(root, 't-2'));
    expect(error.code).toBe(2);
    expect(error.message).toContain('docs/rfcs/one/index.json');
  });

  const task = (extra) => ({ ref: 's-1', title: 'a', file: 'tasks/01-a.md', blockedBy: [], labels: [], ...extra });
  const wrong = [
    ['issues', 'nope', 'rfc'], ['issues', 3, 'rfc'],
    ['issue', 42, 'rfc'], ['issue', '4x', 'rfc'], ['issue', '0', 'rfc'],
    ['upstream', 'o/r', 'rfc'], ['upstream', 'o/r#0', 'rfc'],
    ['issues', 'nope', 'task'], ['issues', 3, 'task'],
    ['issue', 42, 'task'], ['issue', '4x', 'task'], ['issue', '0', 'task'],
    ['upstream', 'o/r', 'task'], ['upstream', 'o/r#0', 'task'],
  ].map(([field, value, level]) => [`${field} ${JSON.stringify(value)} on the ${level}`, field, value, level]);
  it.each(wrong)('refuses %s, naming the file and the field', (_name, field, value, level) => {
    const base = { card: 't-1', title: 'x', tasks: [] };
    const index = level === 'rfc' ? { ...base, [field]: value } : { ...base, tasks: [task({ [field]: value })] };
    writeFileSync(rfcs('one', 'index.json'), JSON.stringify(index));
    const error = failure(() => findByCard(root, 't-2'));
    expect(error.code).toBe(2);
    expect(error.message).toContain('docs/rfcs/one/index.json');
    expect(error.message).toContain(`"${field}"`);
  });
});

describe('readText', () => {
  it('reads the RFC for a card, the task file for a piece and the RFC for the landing piece', () => {
    expect(readText(root, 't-1')).toBe('text one');
    expect(readText(root, 's-1')).toBe('step text');
    expect(readText(root, 's-land')).toBe('text one');
  });

  it('says to check out the branch that carries the RFC when nothing holds the ref', () => {
    const error = failure(() => readText(root, 's-9'));
    expect(error.code).toBe(1);
    expect(error.message).toContain('branch');
    expect(failure(() => readText(join(root, 'none'), 't-1')).code).toBe(1);
  });

  it('says the same when the folder is there and the text file is not', () => {
    rmSync(rfcs('one', 'tasks', '01-step.md'));
    expect(failure(() => readText(root, 's-1')).message).toContain('branch');
  });
});

describe('finding an issue number', () => {
  it('finds a task, the RFC, and says null for an unknown number or no folder', () => {
    setMirror(root, 'one', 's-1', { issue: '42', issues: 'o/r' });
    setMirror(root, 'two', null, { issue: '7', issues: 'o/r' });
    expect(findByIssue(root, '42', 'o/r')).toMatchObject({ ref: 's-1', slug: 'one', issues: 'o/r' });
    expect(findByIssue(root, '7', 'o/r')).toMatchObject({ ref: 't-2', slug: 'two' });
    expect([findByIssue(root, '9', 'o/r'), findByIssue(join(root, 'empty'), '42', 'o/r')]).toEqual([null, null]);
  });

  it('prefers the folder of this repository, and falls back to another one', () => {
    setMirror(root, 'one', null, { issue: '42', issues: 'other/x' });
    setMirror(root, 'two', null, { issue: '42', issues: 'o/r' });
    expect(findByIssue(root, '42', 'o/r')).toMatchObject({ slug: 'two', issues: 'o/r' });
    setMirror(root, 'two', null, { issue: '43' });
    expect(findByIssue(root, '42', 'o/r')).toMatchObject({ slug: 'one', ref: 't-1', issues: 'other/x' });
  });

  it('counts a folder with an issue and no issues as this repository, and lets a task own its issues', () => {
    setMirror(root, 'one', null, { issue: '42' });
    expect(findByIssue(root, '42', 'o/r')).toMatchObject({ ref: 't-1', issues: null });
    setMirror(root, 'one', null, { issues: 'o/r' });
    setMirror(root, 'one', 's-1', { issue: '50', issues: 'other/x' });
    expect(findByIssue(root, '50', 'o/r')).toMatchObject({ ref: 's-1', issues: 'other/x' });
  });
});
