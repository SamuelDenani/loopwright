import { describe, it, expect } from 'vitest';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { boardCtx, makeRfc, addTask, pieces, named, rfcIndex as index, setTracker, writes } from './board-ctx.mjs';
import { repoRoutes } from './fake-repo.mjs';

describe('add-task on the board (A4)', () => {
  it('adds three tasks with an edge between two: three files, three pieces, the landing blocked by all', async () => {
    const board = await boardCtx();
    const rfc = await makeRfc(board);
    const first = await addTask(board, rfc, 'First step', '--label', 'ops');
    const second = await addTask(board, rfc, 'Second step', '--blocked-by', first.out.split('\n')[0]);
    await addTask(board, rfc, 'Third step');
    const [a, b, c] = ['First step', 'Second step', 'Third step'].map((title) => named(board, title)[0]);
    const landing = named(board, 'Land on main')[0];
    expect(second.out).toBe(`${b.id}\n${board.fake.url}/tasks/${rfc}`);
    expect(pieces(board)).toHaveLength(4);
    expect([b.blockedBy, a.blockedBy, c.blockedBy]).toEqual([[a.id], [], []]);
    expect(landing.blockedBy).toEqual([a.id, b.id, c.id]);
    expect(a.notes).toBe('Approved text: docs/rfcs/my-rfc/tasks/01-first-step.md');
    expect(readdirSync(join(board.ctx.root, 'docs', 'rfcs', 'my-rfc', 'tasks'))).toEqual(['01-first-step.md', '02-second-step.md', '03-third-step.md']);
    expect(index(board)).toMatchObject({ landing: landing.id, tasks: [{ ref: a.id, labels: ['ops'] }, { ref: b.id, blockedBy: [a.id] }, { ref: c.id }] });
    expect(board.calls.filter((call) => call.path === 'repo')).toHaveLength(1);
  });

  it('creates the landing piece before the first task, so the card never holds only finished pieces', async () => {
    const board = await boardCtx();
    const rfc = await makeRfc(board);
    await addTask(board, rfc, 'Only step');
    expect(pieces(board).map((piece) => piece.title)).toEqual(['Land on main', 'Only step']);
  });
});

describe('add-task on the board, refusals', () => {
  it('refuses a blocker that is not on the card, and an RFC without a folder, creating nothing', async () => {
    const board = await boardCtx();
    const rfc = await makeRfc(board);
    const bad = await addTask(board, rfc, 'Step', '--blocked-by', 's-999999');
    expect([bad.code, /s-999999/.test(bad.out)]).toEqual([1, true]);
    const { card } = board.fake.addCard({ title: 'Bare idea', detail: 'x' });
    const bare = await addTask(board, card.id, 'Step');
    expect([bare.code, /tracker write/.test(bare.out)]).toEqual([1, true]);
    expect(pieces(board)).toHaveLength(0);
  });
});

describe('add-task after a lost answer (A5)', () => {
  it('a task whose answer was lost is adopted by the next run, not created twice', async () => {
    const board = await boardCtx();
    const rfc = await makeRfc(board);
    await addTask(board, rfc, 'First');
    board.fake.dropNext();
    expect((await addTask(board, rfc, 'Second')).code).toBe(3);
    expect(named(board, 'Second')).toHaveLength(1);
    expect((await addTask(board, rfc, 'Second')).code).toBe(0);
    expect(named(board, 'Second')).toHaveLength(1);
    expect(index(board).tasks.map((task) => task.title)).toEqual(['First', 'Second']);
    expect(named(board, 'Land on main')[0].blockedBy).toHaveLength(2);
  });

  it('a landing piece whose answer was lost is adopted by the next run', async () => {
    const board = await boardCtx();
    const rfc = await makeRfc(board);
    board.fake.dropNext();
    expect((await addTask(board, rfc, 'First')).code).toBe(3);
    expect(pieces(board).map((piece) => piece.title)).toEqual(['Land on main']);
    expect((await addTask(board, rfc, 'First')).code).toBe(0);
    expect(pieces(board).map((piece) => piece.title)).toEqual(['Land on main', 'First']);
    expect(index(board).landing).toBe(pieces(board)[0].id);
  });
});

describe('add-task with the issue mirror', () => {
  const mirrored = (repo = repoRoutes(), tracker = 'integration: agentistics') => boardCtx({ tracker, repo });
  const tasksDir = (board) => join(board.ctx.root, 'docs', 'rfcs', 'my-rfc', 'tasks');

  it('A1: makes one sub-issue per task, labelled task and ops, with the marker and the path, and records the numbers', async () => {
    const repo = repoRoutes();
    const board = await mirrored(repo);
    const rfc = await makeRfc(board);
    const first = await addTask(board, rfc, 'First step', '--label', 'ops');
    await addTask(board, rfc, 'Second step', '--label', 'ops');
    expect(repo.issues).toHaveLength(3);
    const [parent, ...made] = repo.issues;
    const tasks = index(board).tasks;
    expect(made.map((issue) => issue.labels.map((l) => l.name))).toEqual([['task', 'ops'], ['task', 'ops']]);
    expect(repo.links).toEqual(made.map((issue) => ({ parent: parent.number, child: issue.number })));
    expect(made.every((issue) => issue.parent_issue_url)).toBe(true);
    made.forEach((issue, i) => {
      expect(issue.body.trimEnd().endsWith(`Mirror of agentask:${tasks[i].ref}. The status is on the board.`)).toBe(true);
      expect(issue.body).toContain(`Approved text: docs/rfcs/my-rfc/${tasks[i].file}`);
    });
    expect(index(board)).toMatchObject({ issues: 'o/r', tasks: [{ issue: String(made[0].number) }, { issue: String(made[1].number) }] });
    expect(index(board).landing).toBeTruthy();
    expect(index(board)).not.toHaveProperty('landing.issue');
    expect(first.out.split('\n')).toEqual([tasks[0].ref, `${board.fake.url}/tasks/${rfc}`, made[0].html_url]);
  });

  it('A4: with issues off it refuses naming the settings page, and creates no piece, file or write', async () => {
    const repo = repoRoutes();
    const board = await mirrored(repo);
    const rfc = await makeRfc(board);
    repo.issuesOff();
    const before = readFileSync(join(board.ctx.root, 'docs', 'rfcs', 'my-rfc', 'index.json'));
    const result = await addTask(board, rfc, 'First step');
    expect([result.code, /github\.com\/o\/r\/settings/.test(result.out)]).toEqual([1, true]);
    expect(pieces(board)).toHaveLength(0);
    expect(existsSync(tasksDir(board))).toBe(false);
    expect(readFileSync(join(board.ctx.root, 'docs', 'rfcs', 'my-rfc', 'index.json')).equals(before)).toBe(true);
    expect(writes(board)).toHaveLength(1);
  });

  it('A5: an RFC written with both keeps mirroring its tasks when the setting is now the board alone', async () => {
    const repo = repoRoutes();
    const board = await mirrored(repo);
    const rfc = await makeRfc(board);
    setTracker(board, 'provider: agentask');
    expect((await addTask(board, rfc, 'First step')).code).toBe(0);
    expect([repo.issues.length, repo.links.length, index(board).tasks[0].issue]).toEqual([2, 1, '2']);
  });

  it('A5: an RFC written with the board alone makes no issue for its tasks when the setting turns on', async () => {
    const repo = repoRoutes();
    const board = await boardCtx({ tracker: 'provider: agentask', repo });
    const rfc = await makeRfc(board);
    setTracker(board, 'integration: agentistics');
    expect((await addTask(board, rfc, 'First step')).code).toBe(0);
    expect([writes(board), repo.issues.length]).toEqual([[], 0]);
    expect(JSON.stringify(index(board))).not.toContain('issue');
  });

  it('A6: with the board alone the whole path writes nothing to GitHub and the index is the same as before', async () => {
    const board = await boardCtx({ tracker: 'provider: agentask', repo: repoRoutes() });
    const rfc = await makeRfc(board);
    const first = await addTask(board, rfc, 'First step', '--label', 'ops');
    await addTask(board, rfc, 'Second step', '--blocked-by', first.out.split('\n')[0]);
    const [a, b] = ['First step', 'Second step'].map((title) => named(board, title)[0]);
    expect(writes(board)).toEqual([]);
    expect(index(board)).toEqual({
      card: rfc, title: 'My RFC', landing: named(board, 'Land on main')[0].id,
      tasks: [
        { ref: a.id, title: 'First step', file: 'tasks/01-first-step.md', blockedBy: [], labels: ['ops'] },
        { ref: b.id, title: 'Second step', file: 'tasks/02-second-step.md', blockedBy: [a.id], labels: [] },
      ],
    });
  });
});
