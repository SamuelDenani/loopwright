import { describe, it, expect } from 'vitest';
import { readFileSync, writeFileSync } from 'node:fs';
import { queueFile } from '../../tracker/lib/queue.mjs';
import { boardCtx, rfcWithTasks, piece } from './board-ctx.mjs';
import { ok } from './fake-gh.mjs';

const PR = 'https://github.com/o/r/pull/9';
const pull = ok({ number: 9, merged: true, base: { ref: 'feat/x' }, html_url: PR });
const comment = (board, ref, text, ...more) => board.run('comment', ref, '--body-file', board.file(text), ...more);
const block = (board, ref, reason) => board.run('block', ref, '--reason', reason);
const finish = (board, ref) => board.run('finish', ref, '--pr', '9');
const pr = (board, ref) => board.run('pr', ref, '--url', PR, '--state', 'ready');
const firstLine = (result) => result.out.split('\n')[0];
const bodies = (board) => board.fake.book.cards[0].comments.map((found) => found.body);

// An RFC with two tasks, a session that the finish can file, and the board gone.
async function downWith() {
  const board = await boardCtx({ gh: { 'GET pulls/9': pull } });
  const made = await rfcWithTasks(board, 'One', 'Two');
  board.fake.addSession('sess-1');
  board.ctx.env.AGENTOP_MANAGED_ID = 'sess-1';
  await board.fake.stop();
  return { board, ...made };
}

// A run killed between applying an entry and rewriting the file: the file comes back as it was, and the entry is applied once more.
const again = async (board, queue) => {
  await queue();
  const kept = readFileSync(queueFile(board.ctx), 'utf8');
  await board.fake.restart();
  await board.run('renew', board.rfc);
  const state = () => JSON.stringify(board.fake.book.cards[0]) + JSON.stringify(board.fake.book.filings);
  const after = state();
  writeFileSync(queueFile(board.ctx), kept);
  await board.run('renew', board.rfc);
  expect(state()).toBe(after);
  return board;
};

describe('an entry that is replayed once more changes nothing the second time', () => {
  it('comment', async () => {
    const { board, rfc, tasks } = await downWith();
    const done = await again({ ...board, rfc }, () => comment(board, tasks[0], 'once'));
    expect(bodies(done)).toEqual(['once']);
  });

  it('comment --replace', async () => {
    const { board, rfc, tasks } = await downWith();
    await board.fake.restart();
    const id = firstLine(await comment(board, tasks[0], 'v1'));
    await board.fake.stop();
    const done = await again({ ...board, rfc }, () => comment(board, tasks[0], 'v2', '--replace', id));
    expect(bodies(done)).toEqual(['v2']);
  });

  it('pr', async () => {
    const { board, rfc, tasks } = await downWith();
    const done = await again({ ...board, rfc }, () => pr(board, tasks[0]));
    expect([done.fake.book.cards[0].card.links.length, piece(done, tasks[0]).status]).toEqual([1, 'in_review']);
  });

  it('block', async () => {
    const { board, rfc, tasks } = await downWith();
    const done = await again({ ...board, rfc }, () => block(board, tasks[0], 'why'));
    expect([bodies(done), piece(done, tasks[0]).status]).toEqual([['Blocked: why'], 'blocked']);
  });

  it('finish', async () => {
    const { board, rfc, tasks } = await downWith();
    const done = await again({ ...board, rfc }, () => finish(board, tasks[0]));
    expect([done.fake.book.filings.length, piece(done, tasks[0]).status]).toEqual([1, 'done']);
  });
});
