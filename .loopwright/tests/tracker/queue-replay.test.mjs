import { describe, it, expect } from 'vitest';
import { readFileSync, writeFileSync } from 'node:fs';
import { queueFile, readEntries } from '../../tracker/lib/queue.mjs';
import { boardCtx, rfcWithTasks, piece } from './board-ctx.mjs';
import { bad, ok } from './fake-gh.mjs';

const PR = 'https://github.com/o/r/pull/9';
const pull = (merged = true) => ok({ number: 9, merged, base: { ref: 'feat/x' }, html_url: PR });
const comment = (board, ref, text, ...more) => board.run('comment', ref, '--body-file', board.file(text), ...more);
const block = (board, ref, reason) => board.run('block', ref, '--reason', reason);
const finish = (board, ref) => board.run('finish', ref, '--pr', '9');
const pr = (board, ref) => board.run('pr', ref, '--url', PR, '--state', 'ready');
const waiting = (board) => readEntries(queueFile(board.ctx));
const bodies = (board) => board.fake.book.cards[0].comments.map((found) => found.body);
const firstLine = (result) => result.out.split('\n')[0];

// An RFC with two tasks, the board gone, and a session that the finish can file.
async function downWith(gh = { 'GET pulls/9': pull() }) {
  const board = await boardCtx({ gh });
  const made = await rfcWithTasks(board, 'One', 'Two');
  board.fake.addSession('sess-1');
  board.ctx.env.AGENTOP_MANAGED_ID = 'sess-1';
  await board.fake.stop();
  return { board, ...made };
}

describe('a board that is down in the middle of a task (A1)', () => {
  it('queues finish, comment and block: exit 0, each says so, and the file has them in order with what was resolved', async () => {
    const { board, rfc, tasks, landing } = await downWith();
    const results = [await comment(board, tasks[0], 'a note'), await block(board, tasks[0], 'waiting'), await finish(board, tasks[0]), await pr(board, tasks[1])];
    expect(results.map((result) => result.code)).toEqual([0, 0, 0, 0]);
    const said = [`comment ${tasks[0]}`, `block ${tasks[0]}`, `finish ${tasks[0]} (PR #9)`, `pr ${tasks[1]}`];
    results.forEach((result, at) => {
      expect(firstLine(result).startsWith(`queued: ${said[at]}, the board at ${board.fake.url} is not answering (`)).toBe(true);
      expect(firstLine(result).endsWith(')')).toBe(true);
    });
    expect(results[0].out).toMatch(/no id to print/i);
    expect(waiting(board).map((one) => [one.command, one.card, one.piece, one.landing])).toEqual([
      ['comment', rfc, tasks[0], null], ['block', rfc, tasks[0], landing], ['finish', rfc, tasks[0], landing], ['pr', rfc, tasks[1], landing],
    ]);
    expect(waiting(board)[0].args).toEqual({ body: 'a note' });
    expect(waiting(board)[2].args).toEqual({ pr: 9, base: 'feat/x', session: { sessionId: 'sess-1' } });
  });

  it('a comment with --replace is queued with the id it replaces, so its line does not say it has no id', async () => {
    const { board, tasks } = await downWith();
    const result = await comment(board, tasks[0], 'edited', '--replace', 'c-000001');
    expect([result.code, /no id to print/i.test(result.out), waiting(board)[0].args]).toEqual([0, false, { body: 'edited', replace: 'c-000001' }]);
  });

  it.each([
    ['a task that this checkout does not know', (board) => comment(board, 's-000042', 'x'), 1],
    ['a PR that is not merged', (board, tasks) => finish(board, tasks[0]), 1, { 'GET pulls/9': pull(false) }],
    ['GitHub that cannot be asked, whatever its words say', (board, tasks) => finish(board, tasks[0]), 3, { 'GET pulls/9': bad('the board is not answering (HTTP 503)') }],
  ])('queues nothing for %s', async (_name, command, code, gh) => {
    const { board, tasks } = await downWith(gh);
    expect([(await command(board, tasks)).code, waiting(board)]).toEqual([code, []]);
  });

  it.each([['start', (board, tasks) => board.run('start', tasks[0])], ['show', (board, tasks) => board.run('show', tasks[0])]])('%s stops with exit 3 and queues nothing', async (_name, command) => {
    const { board, tasks } = await downWith();
    expect([(await command(board, tasks)).code, waiting(board)]).toEqual([3, []]);
  });
});

describe('the board comes back (A2)', () => {
  it('replays the queue first, in order, before the command that wrote, and prints that after its own lines', async () => {
    const { board, rfc, tasks } = await downWith();
    await comment(board, tasks[0], 'first');
    await block(board, tasks[0], 'waiting');
    await finish(board, tasks[0]);
    await board.fake.restart();
    const result = await board.run('start', tasks[1]);
    const [own, ...report] = result.out.split('\n\n');
    expect([result.code, firstLine(result).startsWith(`${tasks[1]}: leased until`), own.includes(`${board.fake.url}/tasks/${rfc}`)]).toEqual([0, true, true]);
    expect(report.join('\n').split('\n')).toEqual([`replayed: comment ${tasks[0]}`, `replayed: block ${tasks[0]}`, `replayed: finish ${tasks[0]} (PR #9)`]);
    expect([bodies(board), piece(board, tasks[0]).status, waiting(board)]).toEqual([['first', 'Blocked: waiting'], 'done', []]);
    expect(board.fake.book.cards[0].card.claim.by).toMatch(/^loopwright o\/r /);
  });

  it('still shows what it did when the command that follows is refused', async () => {
    const { board, tasks } = await downWith();
    await comment(board, tasks[0], 'first');
    await board.fake.restart();
    const result = await board.run('start', 's-nobody');
    expect(result.code).toBe(1);
    expect(result.out).toMatch(/replayed: comment/);
    expect(bodies(board)).toEqual(['first']);
  });
});

describe('an entry that the board refuses (A3)', () => {
  it('is dropped and reported with the command, the task and what it means, and the others go through', async () => {
    const { board, tasks } = await downWith({ 'GET pulls/9': pull() });
    await comment(board, tasks[0], 'before');
    await block(board, tasks[1], 'waiting');
    await finish(board, tasks[1]);
    await comment(board, tasks[0], 'after');
    await board.fake.restart();
    piece(board, tasks[1]).status = 'abandoned';
    const result = await board.run('start', tasks[0]);
    expect(result.code).toBe(0);
    const lines = result.out.split('\n\n')[1].split('\n');
    expect(lines.filter((line) => line.startsWith('replayed:'))).toEqual([`replayed: comment ${tasks[0]}`, `replayed: comment ${tasks[0]}`]);
    expect(lines.filter((line) => line.startsWith('dropped:')).map((line) => [line.includes(tasks[1]), line.includes('block') || line.includes('finish')])).toEqual([[true, true], [true, true]]);
    expect(lines.find((line) => line.startsWith('dropped: finish'))).toMatch(/merge stands/i);
    expect([bodies(board), waiting(board)]).toEqual([['before', 'after'], []]);
  });
});

describe('a board that is still down with entries waiting', () => {
  it('appends a queueable command after them, and stops any other with exit 3, the queue as it was', async () => {
    const { board, tasks } = await downWith();
    await comment(board, tasks[0], 'one');
    const second = await comment(board, tasks[0], 'two');
    expect(second.out).toMatch(/waiting: 1 queued change\(s\) still wait/);
    const stopped = await board.run('start', tasks[0]);
    expect([stopped.code, waiting(board).map((one) => one.args.body)]).toEqual([3, ['one', 'two']]);
    expect(stopped.out).toMatch(/waiting: 2 queued/);
  });
});

// A run killed between applying an entry and rewriting the file: the file comes back as it was, and the entry is applied once more.
describe('an entry that is replayed once more changes nothing the second time', () => {
  const again = async (board, queue) => {
    await queue();
    const kept = readFileSync(queueFile(board.ctx), 'utf8');
    await board.fake.restart();
    await board.run('renew', board.rfc);
    const after = JSON.stringify(board.fake.book.cards[0]) + JSON.stringify(board.fake.book.filings);
    writeFileSync(queueFile(board.ctx), kept);
    await board.run('renew', board.rfc);
    expect(JSON.stringify(board.fake.book.cards[0]) + JSON.stringify(board.fake.book.filings)).toBe(after);
    return board;
  };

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
