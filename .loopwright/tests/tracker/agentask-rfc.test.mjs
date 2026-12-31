import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync, readdirSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { boardCtx, makeRfc } from './board-ctx.mjs';

const read = (board, ...parts) => readFileSync(join(board.ctx.root, 'docs', 'rfcs', ...parts), 'utf8');
const create = (board, title = 'My RFC') => board.run('create-rfc', '--title', title, '--body-file', board.file('The idea'));

describe('create-rfc on the board (A2, A5)', () => {
  it('creates a card titled with the repository, labels it rfc, and prints its ref then its address', async () => {
    const board = await boardCtx();
    const { code, out } = await create(board);
    const [card] = board.fake.book.cards;
    expect(code).toBe(0);
    expect(out).toBe(`${card.card.id}\n${board.fake.url}/tasks/${card.card.id}`);
    expect(card.card).toMatchObject({ title: 'o/r: My RFC', detail: 'The idea', labels: ['rfc'] });
  });

  it('A2: refuses a title the board already has, and leaves the old card as it was', async () => {
    const board = await boardCtx();
    const old = board.fake.addCard({ title: 'o/r: My RFC', detail: 'somebody else', createdAt: '2025-12-31T00:00:00.000Z' });
    const result = await create(board);
    expect([result.code, result.out.includes(old.card.id)]).toEqual([1, true]);
    expect(old.card).toMatchObject({ detail: 'somebody else', labels: [] });
    expect(board.fake.requests.filter((r) => r.method === 'POST')).toHaveLength(1);
  });

  it('A5: after a lost answer the next run refuses, and names the card and how to continue from it', async () => {
    const board = await boardCtx();
    board.fake.dropNext();
    expect((await create(board)).code).toBe(3);
    board.tick();
    const again = await create(board);
    const { id } = board.fake.book.cards[0].card;
    expect(board.fake.book.cards).toHaveLength(1);
    expect(again.code).toBe(1);
    expect(again.out).toContain(`tracker write ${id}`);
  });

  it('names the card when it was created but could not be labelled', async () => {
    const board = await boardCtx();
    let posts = 0;
    board.ctx.fetch = async (...args) => {
      if (args[1].method === 'POST' && ++posts === 2) throw new TypeError('fetch failed', { cause: { code: 'ECONNREFUSED' } });
      return fetch(...args);
    };
    const result = await create(board);
    expect([result.code, result.out.includes(board.fake.book.cards[0].card.id), /Do not create it again/.test(result.out)]).toEqual([3, true, true]);
  });

});

describe('create-rfc on the board, when it goes wrong', () => {
  it('reports a 404 on a create as the board not knowing the card, whatever the first argument was', async () => {
    const board = await boardCtx();
    board.ctx.fetch = async () => new Response('{"error":"no_such_task"}', { status: 404, headers: { 'content-type': 'application/json' } });
    const result = await create(board);
    expect([result.code, /wrong machine/.test(result.out)]).toEqual([1, true]);
  });

  it('needs an origin remote to name the card', async () => {
    const board = await boardCtx({ remote: null });
    const result = await create(board);
    expect([result.code, /origin/.test(result.out)]).toEqual([2, true]);
    expect(board.fake.requests).toEqual([]);
  });
});

describe('write on the board (A3, A8)', () => {
  it('A3: a card that began as an idea keeps its text, gets the new one, a summary and the path; a second write leaves original.md', async () => {
    const board = await boardCtx();
    const { card } = board.fake.addCard({ title: 'Plain idea', detail: 'first text' });
    const text = `# Plan\n\n${'Long sentence. '.repeat(40)}\n\nSecond paragraph.`;
    const result = await board.run('write', card.id, '--body-file', board.file(text));
    const dir = 'docs/rfcs/plain-idea';
    expect(result).toEqual({ code: 0, out: `${dir}/original.md\n${dir}/rfc.md\n${dir}/index.json` });
    expect([read(board, 'plain-idea', 'original.md'), read(board, 'plain-idea', 'rfc.md')]).toEqual(['first text', text]);
    expect(card.detail).toMatch(/^Long sentence\. .{200,}…\n\nApproved text: docs\/rfcs\/plain-idea\/rfc\.md$/s);
    expect(card.detail.split('\n\n')[0].length).toBeLessThanOrEqual(300);
    expect(card.title).toBe('Plain idea');
    await board.run('write', card.id, '--body-file', board.file('# Plan\n\nA newer plan.'));
    expect([read(board, 'plain-idea', 'original.md'), read(board, 'plain-idea', 'rfc.md')]).toEqual(['first text', '# Plan\n\nA newer plan.']);
    expect(card.detail).toBe('A newer plan.\n\nApproved text: docs/rfcs/plain-idea/rfc.md');
  });

  it('copes with a card that has no text and an RFC that is only headings', async () => {
    const board = await boardCtx();
    const { card } = board.fake.addCard({ title: 'Empty' });
    delete card.detail;
    await board.run('write', card.id, '--body-file', board.file('# Only a heading'));
    expect([read(board, 'empty', 'original.md'), card.detail]).toEqual(['', 'Approved text: docs/rfcs/empty/rfc.md']);
  });

});

describe('write on the board, folders', () => {
  it('names the folder after the title without the repository prefix, or after --slug', async () => {
    const board = await boardCtx();
    const rfc = await makeRfc(board, 'Board & Tasks');
    expect(readdirSync(join(board.ctx.root, 'docs', 'rfcs'))).toEqual(['board-tasks']);
    const other = board.fake.addCard({ title: 'Board & Tasks again', detail: 'x' });
    await board.run('write', other.card.id, '--slug', 'second', '--body-file', board.file('text'));
    expect(existsSync(join(board.ctx.root, 'docs', 'rfcs', 'second', 'rfc.md'))).toBe(true);
    expect(rfc).toBe(board.fake.book.cards[0].card.id);
  });

  it('A8: a title with ../ or a slash keeps the folder inside docs/rfcs', async () => {
    const board = await boardCtx();
    for (const title of ['../../evil', 'a/b\\c/..', '/etc/passwd']) await makeRfc(board, title);
    expect(readdirSync(join(board.ctx.root, 'docs', 'rfcs')).sort()).toEqual(['a-b-c', 'etc-passwd', 'evil']);
    expect(existsSync(join(board.ctx.root, '..', 'evil'))).toBe(false);
  });

  it('refuses a folder that belongs to another card and asks for --slug, changing nothing on the card', async () => {
    const board = await boardCtx();
    await makeRfc(board, 'Same words');
    const other = board.fake.addCard({ title: 'o/r: Same words', detail: 'mine' });
    const result = await board.run('write', other.card.id, '--body-file', board.file('text'));
    expect([result.code, /--slug/.test(result.out), other.card.detail]).toEqual([1, true, 'mine']);
  });

  it('does not touch the card when the files could not be written', async () => {
    const board = await boardCtx();
    const { card } = board.fake.addCard({ title: 'Idea', detail: 'precious' });
    mkdirSync(join(board.ctx.root, 'docs', 'rfcs', 'idea'), { recursive: true });
    writeFileSync(join(board.ctx.root, 'docs', 'rfcs', 'idea', 'rfc.md'), 'not ours');
    expect((await board.run('write', card.id, '--body-file', board.file('text'))).code).toBe(1);
    expect(card.detail).toBe('precious');
  });
});
