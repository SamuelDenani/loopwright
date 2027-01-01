import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync, readdirSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { boardCtx, makeRfc, rfcIndex, setTracker, writes, posts } from './board-ctx.mjs';
import { repoRoutes } from './fake-repo.mjs';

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

describe('write with the issue mirror', () => {
  const mirrored = (repo = repoRoutes()) => boardCtx({ tracker: 'integration: agentistics', repo });

  it('A1: makes one issue labelled rfc, with the marker, the path and the title, and records its number', async () => {
    const repo = repoRoutes();
    const board = await mirrored(repo);
    const rfc = await makeRfc(board);
    expect(repo.issues).toHaveLength(1);
    const [issue] = repo.issues;
    expect([issue.title, issue.labels.map((l) => l.name)]).toEqual(['My RFC', ['rfc']]);
    expect(issue.body).toContain('Approved text: docs/rfcs/my-rfc/rfc.md');
    expect(issue.body.trimEnd().endsWith(`Mirror of agentask:${rfc}. The status is on the board.`)).toBe(true);
    expect(rfcIndex(board)).toMatchObject({ issues: 'o/r', issue: String(issue.number) });
    expect(writes(board)).toHaveLength(1);
    expect(writes(board)[0]).toMatchObject({ method: 'POST' });
  });

  it('A1: the answer ends with the address of the issue', async () => {
    const board = await mirrored();
    const created = await board.run('create-rfc', '--title', 'My RFC', '--body-file', board.file('idea'));
    const result = await board.run('write', created.out.split('\n')[0], '--body-file', board.file('# My RFC\n\nThe plan.'));
    expect(result.out.split('\n').slice(0, 3)).toEqual(['docs/rfcs/my-rfc/original.md', 'docs/rfcs/my-rfc/rfc.md', 'docs/rfcs/my-rfc/index.json']);
    expect(result.out.split('\n').pop()).toBe('https://github.com/o/r/issues/1');
  });

  it('A4: with issues off it refuses, naming the settings page, and writes nothing', async () => {
    const board = await mirrored(repoRoutes({ issuesOn: false }));
    const created = await board.run('create-rfc', '--title', 'My RFC', '--body-file', board.file('idea'));
    const card = board.fake.book.cards[0].card;
    const detail = card.detail;
    const before = posts(board).length;
    const result = await board.run('write', created.out.split('\n')[0], '--body-file', board.file('# My RFC\n\nThe plan.'));
    expect([result.code, /github\.com\/o\/r\/settings/.test(result.out)]).toEqual([1, true]);
    expect([posts(board).length, existsSync(join(board.ctx.root, 'docs', 'rfcs')), writes(board), card.detail]).toEqual([before, false, [], detail]);
  });

  it('A5: an RFC written with the board alone follows the settings when it is written again', async () => {
    const repo = repoRoutes();
    const board = await boardCtx({ tracker: 'provider: agentask', repo });
    const rfc = await makeRfc(board);
    expect(rfcIndex(board).issue).toBeUndefined();
    setTracker(board, 'integration: agentistics');
    await board.run('write', rfc, '--body-file', board.file('# My RFC\n\nThe approved plan.\n\nDetails.'));
    expect([repo.issues.length, rfcIndex(board).issue]).toEqual([1, '1']);
  });

  it('a recorded issue is not made again, and settings that are off do not stop it being kept', async () => {
    const repo = repoRoutes();
    const board = await mirrored(repo);
    const rfc = await makeRfc(board);
    setTracker(board, 'provider: agentask');
    const again = await board.run('write', rfc, '--body-file', board.file('# My RFC\n\nNewer.'));
    expect([again.code, repo.issues.length, writes(board).length]).toEqual([0, 1, 1]);
  });

  it('A6: with the board alone nothing is written to GitHub and the index has no issue keys', async () => {
    const board = await boardCtx({ tracker: 'provider: agentask', repo: repoRoutes() });
    const rfc = await makeRfc(board);
    const result = await board.run('write', rfc, '--body-file', board.file('# My RFC\n\nAgain.'));
    expect(result).toEqual({ code: 0, out: 'docs/rfcs/my-rfc/original.md\ndocs/rfcs/my-rfc/rfc.md\ndocs/rfcs/my-rfc/index.json' });
    expect(writes(board)).toEqual([]);
    expect(Object.keys(rfcIndex(board))).toEqual(['card', 'title', 'landing', 'tasks'].filter((k) => k in rfcIndex(board)));
    expect(rfcIndex(board)).not.toHaveProperty('issue');
    expect(rfcIndex(board)).not.toHaveProperty('issues');
  });
});
