import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it, expect, vi } from 'vitest';
import { boardCtx, rfcIndex, pieces } from './board-ctx.mjs';
import { repoRoutes } from './fake-repo.mjs';

const disk = vi.hoisted(() => ({ full: false }));
vi.mock('../../tracker/lib/rfc-folder.mjs', async (original) => {
  const real = await original();
  return { ...real, setMirror: (...args) => { if (disk.full) throw new Error('ENOSPC: no space left'); return real.setMirror(...args); } };
});

const TITLES = ['First step', 'Second step'];

// The whole run a person would repeat: the card unless it is there, then write and two tasks.
async function script(board) {
  let card = board.fake.book.cards[0]?.card.id;
  if (!card) card = (await board.run('create-rfc', '--title', 'My RFC', '--body-file', board.file('The idea\n\nMore of it.'))).out.split('\n')[0];
  const results = [await board.run('write', card, '--body-file', board.file('# My RFC\n\nThe approved plan.\n\nDetails.'))];
  for (const title of TITLES) results.push(await board.run('add-task', card, '--title', title, '--body-file', board.file(`Text of ${title}`)));
  return results;
}

const fresh = async () => {
  const repo = repoRoutes();
  return { repo, board: await boardCtx({ tracker: 'integration: agentistics', repo }) };
};

const taskFiles = (board) => readdirSync(join(board.ctx.root, 'docs', 'rfcs', 'my-rfc', 'tasks'));
const shape = (board) => pieces(board).map((piece) => piece.title).sort();

// The writes of a clean run, in order, each as 'board' or 'repo'.
const sequence = async () => {
  const { repo, board } = await fresh();
  const order = [];
  const { requests } = board.fake;
  const push = requests.push.bind(requests);
  requests.push = (request) => {
    if (request.method === 'POST') order.push('board');
    return push(request);
  };
  const calls = board.calls;
  const callPush = calls.push.bind(calls);
  calls.push = (call) => {
    if (call.method !== 'GET') order.push('repo');
    return callPush(call);
  };
  await script(board);
  return order;
};

const writesOf = await sequence();

describe('A2: every write of the run can be the last one', () => {
  it('a clean run makes three issues, two linked', async () => {
    const { repo, board } = await fresh();
    await script(board);
    expect(repo.issues).toHaveLength(3);
    expect(repo.links).toHaveLength(2);
    expect(rfcIndex(board).issue).toBe('1');
  });

  it.each(writesOf.map((kind, at) => [`after write ${at + 1} of ${writesOf.length}`, kind, at]))('%s (%s), running it again makes the same three issues', async (_name, kind, at) => {
    const { repo, board } = await fresh();
    const before = writesOf.slice(0, at).filter((other) => other === kind).length + 1;
    if (kind === 'repo') repo.lostAfter(before);
    else {
      const { requests } = board.fake;
      const push = requests.push.bind(requests);
      let count = 0;
      requests.push = (request) => {
        if (request.method === 'POST' && (count += 1) === before) board.fake.dropNext();
        return push(request);
      };
    }
    await script(board);
    const again = await script(board);
    expect(again.map((result) => [result.code, result.out])).toEqual(again.map((result) => [0, result.out]));
    expect(repo.issues).toHaveLength(3);
    expect(repo.links).toHaveLength(2);
    const index = rfcIndex(board);
    expect([index.issue, ...index.tasks.map((task) => task.issue)].every(Boolean)).toBe(true);
    expect(new Set([index.issue, ...index.tasks.map((task) => task.issue)]).size).toBe(3);
    expect(shape(board)).toEqual(['First step', 'Land on main', 'Second step']);
    expect(taskFiles(board)).toHaveLength(2);
  });
});

describe('A7: GitHub failing while the issue is made', () => {
  const blank = 'The idea\n\nMore of it.';
  const start = async () => {
    const { repo, board } = await fresh();
    const card = (await board.run('create-rfc', '--title', 'My RFC', '--body-file', board.file(blank))).out.split('\n')[0];
    const write = () => board.run('write', card, '--body-file', board.file('# My RFC\n\nThe approved plan.\n\nDetails.'));
    const task = (title = 'First step') => board.run('add-task', card, '--title', title, '--body-file', board.file(`Text of ${title}`));
    return { repo, board, card, write, task };
  };

  it('write: exit 3, says what is written and the command to run again; the same command then makes the issue', async () => {
    const { repo, card, write } = await start();
    repo.failOn('POST issues');
    const failed = await write();
    expect(failed.code).toBe(3);
    expect(failed.out).toContain(`The card ${card} and docs/rfcs/my-rfc/ are written`);
    expect(failed.out).toContain('may or may not have been made');
    expect(failed.out).toContain(`tracker write ${card}`);
    expect(repo.issues).toHaveLength(0);
    expect((await write()).code).toBe(0);
    expect(repo.issues).toHaveLength(1);
  });

  it('add-task: exit 3, names the piece, the file and the command; the same command then makes the task issue, linked', async () => {
    const { repo, board, card, write, task } = await start();
    await write();
    repo.failOn('POST issues');
    const failed = await task();
    const [{ id }] = pieces(board).filter((piece) => piece.title === 'First step');
    expect(failed.code).toBe(3);
    expect(failed.out).toContain(`The piece ${id} and docs/rfcs/my-rfc/tasks/`);
    expect(failed.out).toContain(`tracker add-task ${card} --title "First step"`);
    expect(repo.issues).toHaveLength(1);
    expect((await task()).code).toBe(0);
    expect(repo.issues).toHaveLength(2);
    expect(repo.links).toEqual([{ parent: 1, child: 2 }]);
  });

  // The fake has one fault, a 502 (its own 422 is for a child that is linked already).
  it('a failure of the sub-issue link: exit 3, the issue is there, the rerun adds only the link', async () => {
    const { repo, write, task } = await start();
    await write();
    repo.failOn('POST issues/1/sub_issues');
    const failed = await task();
    expect(failed.code).toBe(3);
    expect(failed.out).toContain('is already there');
    expect([repo.issues.length, repo.links.length]).toEqual([2, 0]);
    expect((await task()).code).toBe(0);
    expect([repo.issues.length, repo.links.length]).toEqual([2, 1]);
  });

  it('an index.json that cannot be written: exit 3, the issue is made, the command to run again; the rerun records it', async () => {
    const { repo, board, card, write, task } = await start();
    disk.full = true;
    const failed = await write();
    disk.full = false;
    expect(failed.code).toBe(3);
    expect(failed.out).toContain('ENOSPC');
    expect(failed.out).toContain(`tracker write ${card}`);
    expect(repo.issues).toHaveLength(1);
    expect((await write()).code).toBe(0);
    expect(repo.issues).toHaveLength(1);
    expect(rfcIndex(board).issue).toBe('1');
    disk.full = true;
    const lost = await task();
    disk.full = false;
    expect([lost.code, repo.issues.length]).toEqual([3, 2]);
    expect(lost.out).toContain(`tracker add-task ${card} --title "First step"`);
    expect((await task()).code).toBe(0);
    expect([repo.issues.length, rfcIndex(board).tasks[0].issue]).toEqual([2, '2']);
  });
});
