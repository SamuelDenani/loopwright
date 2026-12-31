import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { queueFile } from '../../tracker/lib/queue.mjs';
import { prOf } from './fake-pulls.mjs';
import { atExit3, cardStatus, fieldsOfApproval, fieldsOfExample, first, piece, scene } from './flow-support.mjs';

const CRITERION = { id: 'A1', action: 'Pay with a card', effect: 'The total drops', check: 'A test pays with one' };
const draft = (rfc, paths) => `Parent RFC: ${rfc}\nPaths: \`${paths}\`\n\nGoal.\n\n- [ ] **A1** Pay with a card → The total drops\n      Check: A test pays with one\n`;

/** The set as /execute-issue section 2 describes it: the fields of its example, then the text of each task as `text` prints it. */
async function setOf({ tracker }, skill, rfc) {
  const shown = JSON.parse((await tracker(skill, 'show', rfc)).out);
  const tasks = [];
  for (const entry of shown.tasks.filter((one) => !one.landing)) {
    const text = (await tracker(skill, 'text', entry.ref)).out;
    const paths = /Paths: `([^`]+)`/.exec(text)[1];
    const known = { id: entry.ref, title: entry.title, paths: [paths], blockedBy: entry.blockedBy.map((one) => one.ref), criteria: [CRITERION], labels: entry.labels };
    // The text is not a field of the example: a command fills it from `text <ref>`, as the line of section 2 does.
    tasks.push({ ...Object.fromEntries(fieldsOfExample().map((name) => [name, known[name]])), text });
  }
  return tasks;
}

/** /grill-rfc, once the tasks exist: the set is registered with the text of each, and the person's approval of each is recorded. */
async function approve(s, { rfc, feat }) {
  const tasks = await setOf(s, 'grill', rfc);
  expect((await s.loop('grill', ['ledger', 'tasks', '--rfc', rfc, '--input', '-'], { base: feat, tasks })).code).toBe(0);
  for (const { id } of tasks) {
    const known = { task: id, by: 'person', who: 'octocat', where: 'answered in the /grill-rfc session, 2026-12-31' };
    const body = Object.fromEntries(fieldsOfApproval().map((name) => [name, known[name]]));
    expect((await s.loop('grill', ['ledger', 'approval', '--rfc', rfc, '--input', '-'], body)).code).toBe(0);
  }
}

/** The approval of each task of the RFC, as `status` says it: who gave it, and whether it is of the text that the task has now. */
async function approvals(s, rfc) {
  const { tasks } = JSON.parse((await s.loop('execute', ['status', '--rfc', rfc, '--json'])).out);
  return tasks.map(({ approval }) => [approval.status, approval.by]);
}

/** /grill-rfc: an RFC, its architecture, its text, two tasks with an edge, and the folder on the feature branch. */
async function grill({ board, ctx, state, git, tracker, loop }, { ops = false } = {}) {
  const { file } = board;
  expect((await tracker('grill', 'which')).out).toMatch(/^tracker: agentask/);
  const rfc = first(await tracker('grill', 'create-rfc', '--title', 'Gift cards', '--body-file', file('Deliberation.', 'deliberation.md')));
  expect(JSON.parse((await tracker('grill', 'show', rfc)).out)).toMatchObject({ kind: 'rfc', tasks: [] });
  expect(first(await tracker('grill', 'comment', rfc, '--body-file', file('flowchart LR', 'architecture.md')))).toMatch(/^c-/);
  expect((await tracker('grill', 'write', rfc, '--body-file', file('# Gift cards\n\nRefined.', 'refined.md'))).code).toBe(0);
  const a = first(await tracker('grill', 'add-task', rfc, '--title', 'Balance', '--body-file', file(draft(rfc, 'src/a/**'), 'a.md')));
  const b = first(await tracker('grill', 'add-task', rfc, '--title', 'Pay', '--body-file', file(draft(rfc, 'src/b/**'), 'b.md'), '--blocked-by', a));
  const c = ops ? first(await tracker('grill', 'add-task', rfc, '--title', 'Deploy', '--body-file', file(draft(rfc, 'src/c/**'), 'c.md'), '--label', 'ops')) : undefined;
  expect((await tracker('grill', 'write', rfc, '--body-file', file('# Gift cards\n\nRefined, with the breakdown.', 'refined.md'))).code).toBe(0);
  const feat = `feat/rfc-${rfc}-gift-cards`;
  await approve({ board, ctx, state, git, tracker, loop }, { rfc, feat });
  expect(git(ctx.root, 'status', '--porcelain', 'docs/rfcs')).not.toBe('');
  git(ctx.root, 'switch', '-c', feat);
  git(ctx.root, 'add', 'docs/rfcs');
  git(ctx.root, 'commit', '-q', '-m', 'docs: the text of the RFC');
  Object.assign(state.bases, { 11: feat, 12: feat, 13: 'main' });
  state.pulls = [[11, a, feat], [12, b, feat], [13, rfc, 'main']].map(([number, ref, base]) => prOf(number, { merged: true, base, body: `Loopwright-Task: agentask:${ref}` }));
  return { rfc, a, b, c, feat };
}

/** /execute-issue, sections 1 and 2 and 3: read, register from `show` and `text` the fields that the example names, and ask what starts. */
async function register({ tracker, loop }, { rfc, feat }) {
  expect((await tracker('execute', 'which')).code).toBe(0);
  const tasks = await setOf({ tracker }, 'execute', rfc);
  expect((await loop('execute', ['ledger', 'tasks', '--rfc', rfc, '--input', '-'], { base: feat, tasks })).code).toBe(0);
  return JSON.parse((await loop('execute', ['next', '--rfc', rfc, '--json'])).out);
}

/** A task on its own branch: the worktree, the lease, the work, and the PR as a draft. */
async function open(s, { rfc, feat }, task, pr) {
  const { ctx, git, tracker } = s;
  const tree = `${ctx.root}-${task}`;
  expect((await tracker('execute', 'start', task)).code).toBe(0);
  git(ctx.root, 'worktree', 'add', '-q', tree, '-b', `task/${task}-work`, feat);
  expect((await tracker('execute', 'renew', rfc)).code).toBe(0);
  writeFileSync(join(tree, `${task}.txt`), 'work\n');
  git(tree, 'add', '-A');
  git(tree, 'commit', '-q', '-m', 'work');
  const link = (await tracker('execute', 'trailer', task, '--base', feat)).out;
  expect([link, (await tracker('execute', 'pr', task, '--url', `https://github.com/o/r/pull/${pr}`, '--state', 'open')).code]).toEqual([`Loopwright-Task: agentask:${task}`, 0]);
  return tree;
}

/** /babysit-pr: ready, then merged: the ledger, the merge in git, and the task finished. */
async function merge(s, { rfc }, task, pr) {
  const { ctx, git, tracker, loop } = s;
  expect((await tracker('babysit', 'pr', task, '--url', `https://github.com/o/r/pull/${pr}`, '--state', 'ready')).code).toBe(0);
  git(ctx.root, 'merge', '-q', '--no-ff', '-m', `merge ${task}`, `task/${task}-work`);
  const commit = git(ctx.root, 'rev-parse', 'HEAD');
  expect((await loop('babysit', ['ledger', 'merged', '--rfc', rfc, '--input', '-'], { task, pr, commit, files: [`${task}.txt`] })).code).toBe(0);
  return tracker('babysit', 'finish', task, '--pr', String(pr));
}

/** The feature branch into the default branch: its line, the merge, and the RFC finished and released. */
async function land(s, { rfc, feat }) {
  const { ctx, git, tracker } = s;
  expect((await tracker('execute', 'trailer', rfc, '--base', 'main')).out).toBe(`Loopwright-Task: agentask:${rfc}`);
  git(ctx.root, 'switch', '-q', 'main');
  git(ctx.root, 'merge', '-q', '--no-ff', '-m', 'merge the RFC', feat);
  expect(cardStatus(s.board)).not.toBe('done');
  expect((await tracker('babysit', 'finish', rfc, '--pr', '13')).code).toBe(0);
  expect((await tracker('babysit', 'release', rfc)).code).toBe(0);
  expect((await tracker('babysit', 'reconcile', rfc)).code).toBe(0);
}

describe('the three skills, from the card to the merge into the default branch (A4)', () => {
  it('has a command for every step, and the card closes only at the end', async () => {
    const s = await scene();
    const ids = await grill(s);
    const wave = await register(s, ids);
    expect([wave.start.map(({ id }) => id), wave.wait.map(({ id }) => id)]).toEqual([[ids.a], [ids.b]]);
    expect(await approvals(s, ids.rfc)).toEqual([['ok', 'person'], ['ok', 'person']]);
    await open(s, ids, ids.a, 11);
    expect((await merge(s, ids, ids.a, 11)).code).toBe(0);
    expect([piece(s.board, ids.a).status, cardStatus(s.board)]).toEqual(['done', 'in_progress']);
    const next = JSON.parse((await s.loop('execute', ['next', '--rfc', ids.rfc, '--json'])).out);
    expect(next.start.map(({ id }) => id)).toEqual([ids.b]);
    await open(s, ids, ids.b, 12);
    expect((await merge(s, ids, ids.b, 12)).code).toBe(0);
    expect(cardStatus(s.board)).not.toBe('done');
    await land(s, ids);
    expect([piece(s.board, ids.b).status, cardStatus(s.board)]).toEqual(['done', 'done']);
    expect(JSON.parse((await s.loop('execute', ['next', '--rfc', ids.rfc, '--json'])).out).finished).toBe(true);
  });
});

describe('a task that the ledger must not start, and the board that stops (A5, A6)', () => {
  it('keeps an ops task out of the wave, because the example of section 2 names its labels', async () => {
    const s = await scene();
    const ids = await grill(s, { ops: true });
    const wave = await register(s, ids);
    expect([wave.start.map(({ id }) => id), wave.wait.map(({ id }) => id)]).toEqual([[ids.a], [ids.b, ids.c]]);
    expect(await approvals(s, ids.rfc)).toHaveLength(3);
  });

  it('lets the skill go on where it says so, queues the changes in order, and replays them when the board is back', async () => {
    const s = await scene();
    const ids = await grill(s);
    await register(s, ids);
    await open(s, ids, ids.a, 11);
    const { stop, goOn } = atExit3();
    await s.board.fake.stop();
    // A tick finds the RFC of a task with the board down, so it does not stop there.
    expect((await s.tracker('babysit', 'text', ids.a)).out).toContain(`Parent RFC: ${ids.rfc}`);
    expect(stop).toEqual(['which', 'text']);
    for (const command of ['renew', 'release', 'reconcile']) {
      expect([command, (await s.tracker('babysit', command, ids.rfc)).code, goOn.includes(command)]).toEqual([command, 3, true]);
    }
    const queued = [await s.tracker('execute', 'pr', ids.a, '--url', 'https://github.com/o/r/pull/11', '--state', 'open'), await s.tracker('execute', 'comment', ids.a, '--body-file', s.board.file('spec', 'spec.md'))];
    expect(queued.map((one) => [one.code, first(one).startsWith('queued:')])).toEqual([[0, true], [0, true]]);
    expect((await merge(s, ids, ids.a, 11)).code).toBe(0);
    expect((await s.tracker('execute', 'start', ids.b)).code).toBe(3);
    expect(s.git(s.ctx.root, 'worktree', 'list').split('\n')).toHaveLength(2);
    const lines = readFileSync(queueFile(s.ctx), 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line));
    expect(lines.map(({ command }) => command)).toEqual(['pr', 'comment', 'pr', 'finish']);
    await s.board.fake.restart();
    const seen = s.board.fake.requests.length;
    expect((await s.tracker('execute', 'start', ids.b)).code).toBe(0);
    expect(existsSync(queueFile(s.ctx)) ? readFileSync(queueFile(s.ctx), 'utf8').trim() : '').toBe('');
    const writes = s.board.fake.requests.slice(seen).filter(({ method, path }) => method === 'POST' && /\/(comments|subtasks)$/.test(path));
    expect(writes.map(({ body }) => body.status ?? 'comment')).toEqual(['comment', 'in_review', 'done', 'in_progress']);
    expect([piece(s.board, ids.a).status, piece(s.board, ids.b).status]).toEqual(['done', 'in_progress']);
  });
});
