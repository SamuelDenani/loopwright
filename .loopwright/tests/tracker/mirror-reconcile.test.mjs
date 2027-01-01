import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it, expect } from 'vitest';
import { boardCtx, rfcWithTasks, piece, writes } from './board-ctx.mjs';
import { repoRoutes } from './fake-repo.mjs';
import { bad } from './fake-gh.mjs';
import { prOf } from './fake-pulls.mjs';
import { markerLine } from '../../tracker/lib/marker.mjs';

// The RFC is #1, One is #2, Two is #3 (the mirror makes the issues in the order of the writes).
const scene = async (pulls, wrap = (routes) => routes) => {
  const repo = repoRoutes({ pulls });
  const board = await boardCtx({ tracker: 'integration: agentistics', repo: wrap(repo) });
  const made = await rfcWithTasks(board, 'One', 'Two');
  board.fake.addSession('sess-1');
  board.ctx.env.AGENTOP_MANAGED_ID = 'sess-1';
  return { board, repo, ...made };
};

describe('A3: reconcile finds the task through the index', () => {
  it('the Loopwright-Task line decides, an issue line alone finds the task, an unknown issue names nothing', async () => {
    const probe = await scene([]);
    const { board, rfc, tasks } = await scene([
      prOf(11, { merged: true, body: `Closes #3\nLoopwright-Task: agentask:${probe.tasks[0]}` }),
      prOf(12, { merged: true, body: 'Part of #3' }),
      prOf(13, { merged: true, body: 'Closes #99' }),
    ]);
    const result = await board.run('reconcile', rfc);
    const lines = result.out.split('\n');
    expect(result.code).toBe(0);
    expect(lines.filter((line) => line.startsWith(`${tasks[0]}:`))).toEqual([expect.stringMatching(/finished.*PR #11/)]);
    expect(lines.filter((line) => line.startsWith(`${tasks[1]}:`))).toEqual([expect.stringMatching(/finished.*PR #12/)]);
    expect(result.out).not.toContain('#13');
    expect([piece(board, tasks[0]).status, piece(board, tasks[1]).status]).toEqual(['done', 'done']);
  });
});

const indexFile = (board) => join(board.ctx.root, 'docs', 'rfcs', 'my-rfc', 'index.json');
const editIndex = (board, edit) => {
  const index = JSON.parse(readFileSync(indexFile(board), 'utf8'));
  edit(index);
  writeFileSync(indexFile(board), JSON.stringify(index));
};
const state = (repo, n) => repo.issues[n - 1];

const run = async (prep, wrap) => {
  const made = await scene([], wrap);
  const { repo } = made;
  prep?.(made);
  const before = writes(made.board).length;
  const result = await made.board.run('reconcile', made.rfc);
  return { ...made, repo, result, wrote: writes(made.board).length - before };
};

describe('each row of the table (A5): the status against the issue', () => {
  it('done / open: closes the issue as completed, with no comment', async () => {
    const { board, repo, result, wrote } = await run(({ board: b, tasks }) => { piece(b, tasks[0]).status = 'done'; });
    expect(result.code).toBe(0);
    expect(result.out).toContain('#2');
    expect(result.out).toContain('closed as completed');
    expect([state(repo, 2).state, state(repo, 2).state_reason, repo.comments(2), wrote]).toEqual(['closed', 'completed', [], 1]);
    expect(board.calls.length).toBeGreaterThan(0);
  });

  it('abandoned / open: closes it as not planned', async () => {
    const { repo, result } = await run(({ board: b, tasks }) => { piece(b, tasks[0]).status = 'abandoned'; });
    expect([result.code, state(repo, 2).state, state(repo, 2).state_reason]).toEqual([0, 'closed', 'not_planned']);
  });

  it.each(['done', 'abandoned'])('%s / reopened by a person: says so and writes nothing', async (status) => {
    const { repo, result, wrote } = await run(({ board: b, tasks, repo: r }) => { piece(b, tasks[0]).status = status; r.close(2); r.reopen(2); });
    expect([result.code, wrote, state(repo, 2).state]).toEqual([0, 0, 'open']);
    expect(result.out).toContain('reopened by a person');
  });

  it('not finished / closed by a person: says so, leaves both alone', async () => {
    const { board, tasks, repo, result, wrote } = await run(({ board: b, tasks: t, repo: r }) => { piece(b, t[1]).status = 'in_review'; r.close(3, 'completed'); });
    expect(result.out).toContain('closed by a person');
    expect([result.code, wrote, piece(board, tasks[1]).status, state(repo, 3).state]).toEqual([0, 0, 'in_review', 'closed']);
  });

  it('gone and moved: says so and makes no new issue', async () => {
    for (const [prep, word] of [
      [(r) => r.remove(2), 'gone'], [(r) => r.move(2), 'moved'],
      [(r) => { state(r, 2).pull_request = { url: 'x' }; }, 'moved'],
    ]) {
      const { repo, result, wrote } = await run(({ repo: r }) => prep(r));
      expect(result.out).toContain(word);
      expect([result.code, wrote, repo.issues.length]).toEqual([0, 0, 3]);
    }
  });

});

describe('each row of the table (A5): the number and the rest', () => {
  it('no number, found by its marker: takes it, and records the number', async () => {
    const { board, repo, result, wrote } = await run(({ board: b, tasks }) => editIndex(b, (i) => { delete i.tasks.find((t) => t.ref === tasks[0]).issue; }));
    expect(result.out).toContain('taken');
    expect([wrote, repo.issues.length, JSON.parse(readFileSync(indexFile(board), 'utf8')).tasks[0].issue]).toEqual([0, 3, '2']);
  });

  it('no number, marker of an untrusted author: not taken, and the command is named', async () => {
    const { board, repo, result } = await run(({ board: b, tasks, repo: r }) => {
      editIndex(b, (i) => { delete i.tasks.find((t) => t.ref === tasks[0]).issue; });
      r.remove(2);
      r.seed({ title: 'One', body: `x\n\n${markerLine(tasks[0])}`, labels: ['task'], author_association: 'NONE' });
    });
    expect(result.out).toContain('tracker add-task');
    expect(JSON.parse(readFileSync(indexFile(board), 'utf8')).tasks[0].issue).toBeUndefined();
    expect(repo.issues.length).toBe(4);
  });

  it('no number, not found: names the command to run again and makes nothing', async () => {
    const { rfc, repo, result, wrote } = await run(({ board: b, tasks, repo: r }) => { editIndex(b, (i) => { delete i.tasks.find((t) => t.ref === tasks[0]).issue; }); r.remove(2); });
    expect(result.out).toContain(`tracker add-task ${rfc} --title "One" --body-file <file>`);
    expect([wrote, repo.issues.length]).toEqual([0, 3]);
  });

  it('the RFC own number missing: names write', async () => {
    const { rfc, result } = await run(({ board: b, repo: r }) => { editIndex(b, (i) => { delete i.issue; }); r.remove(1); });
    expect(result.out).toContain(`tracker write ${rfc} --body-file <file>`);
  });

  const finished = ({ board: b, repo: r }) => {
    b.fake.book.cards[0].pieces.forEach((p) => { p.status = 'done'; });
    b.fake.book.cards[0].card.status = 'done';
    [1, 2, 3].forEach((n) => r.close(n));
  };

  it('done / closed: everything agrees, and only GETs were made', async () => {
    const { rfc, result, wrote } = await run(finished);
    expect(result.out).toBe(`${rfc}: the tracker and the PRs agree`);
    expect(wrote).toBe(0);
  });

  it('the card done with the RFC issue open closes #1', async () => {
    const { repo } = await run((made) => { finished(made); made.repo.reopen(1); made.repo.close(1); made.repo.issues[0].state = 'open'; made.repo.issues[0].state_reason = null; });
    expect([state(repo, 1).state, state(repo, 1).state_reason]).toEqual(['closed', 'completed']);
  });

  it('a failure on one issue is a line for it, the others are checked', async () => {
    const { repo, result } = await run(({ board: b, tasks, repo: r }) => { tasks.forEach((t) => { piece(b, t).status = 'done'; }); }, (routes) => new Proxy(routes, { get: (t, k) => (k === 'GET issues/2' ? () => bad('HTTP 502', 1) : t[k]) }));
    expect(result.code).toBe(0);
    expect(result.out).toContain('#2');
    expect(result.out).toContain('could not be checked');
    expect(state(repo, 3).state).toBe('closed');
  });

  it('the board alone asks GitHub for nothing beyond the pulls', async () => {
    const board = await boardCtx({ tracker: 'provider: agentask', repo: repoRoutes() });
    const { rfc } = await rfcWithTasks(board, 'One');
    const seen = board.calls.length;
    const result = await board.run('reconcile', rfc);
    expect(result.out).toBe(`${rfc}: the tracker and the PRs agree`);
    expect(board.calls.slice(seen).map((call) => call.path.split('?')[0])).toEqual(expect.arrayContaining(['repo']));
    expect(board.calls.slice(seen).every((call) => call.method === 'GET' && /^(repo|pulls)/.test(call.path))).toBe(true);
  });
});
