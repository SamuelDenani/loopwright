/**
 * The cases of tracker.md for one side missing, and the steps to try it on a real install.
 * Its facts are checked against the fake board and the fake repo.
 */
import { describe, it, expect } from 'vitest';
import { piece, writes } from './board-ctx.mjs';
import { agentaskAdapter } from '../../tracker/adapters/agentask.mjs';
import { page, blocks } from './doc-follow.mjs';
import { sectionOf, carrying, fresh, reconciled } from './doc-support.mjs';

describe('When one side is missing (A3): each case of the page is what the code does', () => {
  const section = sectionOf('When one side is missing');

  it('has the section, and no em dash in it', () => {
    expect(section).not.toBe('');
    expect(section).not.toContain('\u2014');
  });

  it.each(['write', 'task'])('board down on %s: exit 3 and no issue is made', async (verb) => {
    expect(section).toMatch(/`write` and `add-task` make no issue/);
    const made = await fresh();
    if (verb === 'task') await made.write();
    const issues = made.repo.issues.length;
    await made.board.fake.stop();
    expect([(await made[verb]()).code, made.repo.issues.length]).toEqual([3, issues]);
  });

  it('finish with the board down is queued, the issue is left alone and the replay asks only the board', async () => {
    expect(section).toMatch(/queued `finish` leaves the issue alone, and the replay asks only the board/);
    const { board, repo, tasks } = await carrying();
    await board.fake.stop();
    const result = await board.run('finish', tasks[0], '--pr', '9');
    expect([result.code, result.out.startsWith('queued')]).toEqual([0, true]);
    await board.fake.restart();
    const before = board.calls.length;
    await agentaskAdapter(board.ctx).replay();
    expect([board.calls.length, repo.issues[1].state]).toEqual([before, 'open']);
  });

  it.each(['write', 'task'])('GitHub down on %s: exit 3, and the command to run again finishes the job', async (verb) => {
    expect(section).toMatch(/GitHub down on `write` or `add-task` is exit 3[^.]*same command to run again, which finishes the job/);
    const made = await fresh();
    if (verb === 'task') await made.write();
    made.repo.failOn('POST issues');
    const failed = await made[verb]();
    expect(failed.code).toBe(3);
    expect(failed.out).toMatch(/Run `tracker (write|add-task) .*` to go on/);
  });

  it('GitHub down after the task is closed: exit 0, and a line says the issue is still open', async () => {
    expect(section).toMatch(/GitHub down after the task is closed is exit 0, with a line that the issue is still open/);
    const { board, repo, tasks } = await carrying();
    repo.failOn('PATCH issues/2');
    const result = await board.run('finish', tasks[0], '--pr', '9');
    expect([result.code, piece(board, tasks[0]).status]).toEqual([0, 'done']);
    expect(result.out.split('\n').at(-1)).toContain('#2 is still open');
  });

  it('a run that died after the issue was made finds it by its marker, and makes no second one', async () => {
    expect(section).toMatch(/finds it by its marker when run again, and makes no second issue/);
    const { repo, write } = await fresh();
    repo.lostAfter(1);
    await write();
    expect((await write()).code).toBe(0);
    expect(repo.issues).toHaveLength(1);
  });

  it('issues turned off in origin are refused before anything is written', async () => {
    expect(section).toMatch(/Issues turned off in `origin` is refused \(exit 1\) before anything is written/);
    const { board, repo, write } = await fresh();
    repo.issuesOff();
    const before = writes(board).length;
    const result = await write();
    expect([result.code, writes(board).length, repo.issues.length]).toEqual([1, before, 0]);
    expect(result.out).toContain('Issues are turned off');
  });

  it('GitHub closing the issue because the PR merged needs nothing', async () => {
    expect(section).toMatch(/GitHub closing the issue because the PR merged needs nothing/);
    const { board, repo, tasks } = await carrying();
    repo.close(2);
    const before = board.calls.length;
    const result = await board.run('finish', tasks[0], '--pr', '9');
    expect(result.code).toBe(0);
    expect(board.calls.slice(before).filter((call) => call.method !== 'GET')).toEqual([]);
    expect(repo.comments(2)).toEqual([]);
  });
});

describe('When one side is missing (A3): what reconcile does with the issues', () => {
  const section = sectionOf('When one side is missing');

  it.each([['done', 'completed'], ['abandoned', 'not_planned']])('reconcile closes the issue of a task that is %s, as %s', async (status, reason) => {
    expect(section).toMatch(/closes the issue of a task that is done as completed, and of one that is abandoned as not planned/);
    const { repo } = await reconciled(({ board, tasks }) => { piece(board, tasks[0]).status = status; });
    expect([repo.issues[1].state, repo.issues[1].state_reason]).toEqual(['closed', reason]);
  });

  it('reconcile prints and leaves alone a closed issue of an open task, and a reopened one of a done task', async () => {
    expect(section).toMatch(/prints and leaves alone an issue that a person closed while the task is not done, or reopened while it is done/);
    const closed = await reconciled(({ repo }) => repo.close(2, 'completed'));
    expect([closed.result.out, closed.wrote]).toEqual([expect.stringContaining('closed by a person'), 0]);
    const reopened = await reconciled(({ board, tasks, repo }) => { piece(board, tasks[0]).status = 'done'; repo.close(2); repo.reopen(2); });
    expect([reopened.result.out, reopened.wrote, reopened.repo.issues[1].state]).toEqual([expect.stringContaining('reopened by a person'), 0, 'open']);
  });

  it.each([['gone', (repo) => repo.remove(2)], ['moved', (repo) => repo.move(2)]])('reconcile prints an issue that is %s and makes no new one', async (word, prep) => {
    expect(section).toMatch(/An issue that is gone or moved is printed too, and no new one is made/);
    const { repo, result, wrote } = await reconciled(({ repo: r }) => prep(r));
    expect(result.out).toContain(word);
    expect([wrote, repo.issues.length]).toEqual([0, 3]);
  });
});


describe('Try it on a real install (A5)', () => {
  const section = sectionOf('Try it on a real install');
  const steps = section.split('\n').filter((line) => /^\d+\. /.test(line)).map((line) => line.replace(/^\d+\. /, ''));
  const COMMAND = /`(gh|git|rm|node \.loopwright\/tracker\/cli\.mjs) [^`]+`/g;
  const looking = (step) => /^(Look at|Check|Confirm)\b/.test(step);
  // one action: a look with no command in it, or one command with no second verb of doing
  const one = (step) => {
    const commands = step.match(COMMAND) ?? [];
    if (looking(step)) return commands.length === 0 && !/\b(then|and then)\b/.test(step);
    return (commands.length === 1 || /^Abandon the card by hand\b/.test(step)) && !/\bthen\b/.test(step) && !/^[^`]*`[^`]+`[^.]*\b(and|then) [a-z]+ /.test(step.replace(/, (once|after)[^.]*/, ''));
  };

  it('has numbered steps, each one command or one look, and no em dash', () => {
    expect(steps.length).toBeGreaterThanOrEqual(10);
    expect(steps.filter((step) => !one(step))).toEqual([]);
    expect(one('Check the board, abandon the card by hand, delete `docs/rfcs/loopwright-trial/`, then leave the branch')).toBe(false);
    expect(one('Run `node .loopwright/tracker/cli.mjs which`, then `node .loopwright/tracker/cli.mjs check`.')).toBe(false);
  });

  it('gives a step that makes the PR body to look at, and names every command', () => {
    expect(steps.findIndex((step) => /`node \.loopwright\/tracker\/cli\.mjs trailer <task-1>/.test(step))).toBeLessThan(steps.findIndex((step) => /^Look at what `trailer` printed/.test(step)));
    expect(steps.filter((step) => /\bthe other lines\b/.test(step))).toEqual([]);
    expect(section).not.toContain('\u2014');
  });

  it('starts with a fork that has issues turned on, and keeps the gh line out of the bash blocks', () => {
    expect(steps[0]).toMatch(/`gh repo edit <owner>\/<fork> --enable-issues`/);
    expect(section).toContain('https://github.com/<owner>/<fork>/settings');
    expect(section).toContain('Features, Issues');
    expect(blocks('bash').join('\n')).not.toMatch(/\bgh /);
  });

  it('says what to look at in the fork', () => {
    ['Part of #N', 'Closes #N', '`rfc`', '`task`', 'Mirror of agentask:', 'Loopwright trial'].forEach((word) => expect(section).toContain(word));
    expect(section).toMatch(/issue of the RFC and one for each task/);
  });

  it('says how to undo it by hand, and does not claim that the code deletes anything', () => {
    expect(section).toMatch(/`gh issue close <n> --reason "not planned"`/);
    expect(section).toMatch(/abandon the card by hand/i);
    expect(section).toContain('`rm -r docs/rfcs/loopwright-trial/`');
    expect(section).toMatch(/`git branch -D <branch>`/);
    expect(section).toMatch(/never deletes an issue or a card/);
    expect(section).not.toMatch(/(?<!never )deletes (the|an) (issue|card)/i);
  });

  it('says plainly that the board and the issue routes have only run on fakes', () => {
    expect(section).toMatch(/fake board and a fake `gh`/);
    expect(section).toMatch(/not yet (been )?run[^.]*real fork/i);
    expect(section).toMatch(/sub-issues/);
    expect(section).toMatch(/the mirror/);
    expect(page).not.toContain('## What was never run on a real board');
  });
});
