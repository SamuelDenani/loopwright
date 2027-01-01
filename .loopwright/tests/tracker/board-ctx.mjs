// A whole tracker run against the fake board: a real git repository as root, the board's address in the user file,
// and `gh` faked. The clock is the test's, shared by the context and the fake board.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach } from 'vitest';
import { main } from '../../tracker/cli.mjs';
import { realContext } from '../../tracker/lib/context.mjs';
import { startBoard } from '../support/fake-board.mjs';
import { cleanup, makeCtx } from './ctx.mjs';
import { ghCtx, ok, bodyFile } from './fake-gh.mjs';

const open = [];
afterEach(async () => {
  cleanup();
  for (const fake of open.splice(0)) await fake.close(); // rejects on a forbidden request, which fails the test
});

// `repo`, when given, is the whole table of `gh` (see fake-repo.mjs); `tracker` is the lines under `tracker:` of the user file.
const userFile = (tracker, url) => `tracker:\n  ${tracker.split('\n').join('\n  ')}\n  agentask:\n    url: ${url}\n`;

export async function boardCtx({ version, gh = {}, repo, tracker = 'provider: agentask', remote = 'https://github.com/o/r.git' } = {}) {
  const clock = { at: Date.parse('2026-01-01T00:00:00Z') };
  const fake = await startBoard({ version, now: () => clock.at });
  open.push(fake);
  const { ctx: fakeGh, calls } = ghCtx(repo ?? { 'GET repo': ok({ full_name: 'o/r', default_branch: 'main' }), ...gh });
  const real = realContext();
  const base = makeCtx({ user: userFile(tracker, fake.url) });
  const ctx = {
    ...base, fetch: globalThis.fetch, now: () => new Date(clock.at),
    exec: (file, args, options) => (file === 'gh' ? fakeGh : real).exec(file, args, { cwd: base.root, ...options }),
  };
  ctx.exec('git', ['init', '-q']);
  if (remote) ctx.exec('git', ['remote', 'add', 'origin', remote]);
  const run = (...args) => main(args, ctx);
  const file = (text, name) => bodyFile(ctx, text, name);
  return { ctx, fake, calls, url: fake.url, run, file, tick: () => { clock.at += 1000; }, advance: (ms) => { clock.at += ms; } };
}

// Change the setting between two commands: rewrites the user file of this context.
export const setTracker = (board, lines) => writeFileSync(join(board.ctx.home, '.loopwright', 'config.yml'), userFile(lines, board.url));

// The calls to GitHub that write.
export const writes = (board) => board.calls.filter((call) => call.method !== 'GET');

// An RFC on the board with its text in the repo: the ref of the card.
export async function makeRfc(board, title = 'My RFC') {
  const created = await board.run('create-rfc', '--title', title, '--body-file', board.file('The idea\n\nMore of it.'));
  const ref = created.out.split('\n')[0];
  await board.run('write', ref, '--body-file', board.file('# My RFC\n\nThe approved plan.\n\nDetails.'));
  return ref;
}

export const addTask = (board, rfc, title, ...more) => board.run('add-task', rfc, '--title', title, '--body-file', board.file(`Text of ${title}`), ...more);

// What the board and the repo hold for the first card, for the assertions.
export const pieces = (board) => board.fake.book.cards[0].pieces;
export const named = (board, title) => pieces(board).filter((piece) => piece.title === title);
export const rfcIndex = (board) => JSON.parse(readFileSync(join(board.ctx.root, 'docs', 'rfcs', 'my-rfc', 'index.json'), 'utf8'));

// An RFC with tasks on the board: the card, the refs of the tasks in order, and the landing piece.
export async function rfcWithTasks(board, ...titles) {
  const rfc = await makeRfc(board);
  const tasks = [];
  for (const title of titles) tasks.push((await addTask(board, rfc, title)).out.split('\n')[0]);
  return { rfc, tasks, landing: rfcIndex(board).landing };
}

export const piece = (board, id) => pieces(board).find((p) => p.id === id);
export const posts = (board) => board.fake.requests.filter((request) => request.method === 'POST');
