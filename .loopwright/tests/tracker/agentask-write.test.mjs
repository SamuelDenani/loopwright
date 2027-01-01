import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync, readdirSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { boardCtx, makeRfc } from './board-ctx.mjs';

const read = (board, ...parts) => readFileSync(join(board.ctx.root, 'docs', 'rfcs', ...parts), 'utf8');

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
    delete card.labels;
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

describe('write on the board, what it must not do to a card', () => {
  it('sends the labels the card already has together with rfc, and labels a card that lost its rfc label', async () => {
    const board = await boardCtx();
    const { card } = board.fake.addCard({ title: 'Idea', detail: 'text' });
    card.labels = ['mine'];
    await board.run('write', card.id, '--body-file', board.file('# Plan\n\nThe plan.'));
    expect(card.labels).toEqual(['mine', 'rfc']);
    await board.run('write', card.id, '--body-file', board.file('# Plan\n\nThe plan again.'));
    expect(card.labels).toEqual(['mine', 'rfc']);
    const writes = board.fake.requests.filter((r) => r.method === 'POST' && r.body.detail);
    expect(writes[0].body.labels).toEqual(['mine', 'rfc']);
  });

  it('refuses a card that says its text is in the repo when this checkout has no folder, and writes nothing', async () => {
    const board = await boardCtx();
    const { card } = board.fake.addCard({ title: 'Idea', detail: 'Plan.\n\nApproved text: docs/rfcs/idea/rfc.md' });
    const result = await board.run('write', card.id, '--body-file', board.file('# Plan\n\nA new plan.'));
    expect([result.code, /branch/.test(result.out), existsSync(join(board.ctx.root, 'docs'))]).toEqual([1, true, false]);
    expect(card.detail).toBe('Plan.\n\nApproved text: docs/rfcs/idea/rfc.md');
  });

  it.each([
    ['another repository', 'x/y: Their RFC', 1],
    ['the same repository in other case', 'O/R: Our RFC', 0],
    ['no prefix', 'Our RFC', 0],
  ])('a card of %s (%s) gives code %i', async (_name, title, code) => {
    const board = await boardCtx();
    const { card } = board.fake.addCard({ title, detail: 'their text' });
    const result = await board.run('write', card.id, '--body-file', board.file('# Plan\n\nOurs.'));
    expect(result.code).toBe(code);
    if (code === 1) expect([card.detail, existsSync(join(board.ctx.root, 'docs'))]).toEqual(['their text', false]);
  });

  it('refuses a --slug that is not the folder of the card, and a --slug that is a path', async () => {
    const board = await boardCtx();
    const rfc = await makeRfc(board);
    const other = await board.run('write', rfc, '--slug', 'other', '--body-file', board.file('# Plan\n\nAgain.'));
    expect([other.code, /docs\/rfcs\/my-rfc/.test(other.out)]).toEqual([1, true]);
    const fresh = board.fake.addCard({ title: 'Fresh', detail: 'x' });
    const path = await board.run('write', fresh.card.id, '--slug', '../x', '--body-file', board.file('# Plan\n\nAgain.'));
    expect(path.code).toBe(2);
    expect(readdirSync(join(board.ctx.root, 'docs', 'rfcs'))).toEqual(['my-rfc']);
  });
});
