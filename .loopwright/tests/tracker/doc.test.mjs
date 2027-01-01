/**
 * docs/loopwright/tracker.md is one page that a person follows from nothing to a finished task.
 * These tests follow it too: the commands in its bash blocks are run, in order, against the fake board.
 */
import { describe, it, expect } from 'vitest';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { parse } from 'yaml';
import { main } from '../../tracker/cli.mjs';
import { LEASE_MS } from '../../tracker/adapters/agentask-lease.mjs';
import { RANGE } from '../../tracker/lib/agentistics-version.mjs';
import { DEFAULT_URL, resolveSettings } from '../../tracker/lib/settings.mjs';
import { boardCtx, rfcWithTasks, piece, writes } from './board-ctx.mjs';
import { agentaskAdapter } from '../../tracker/adapters/agentask.mjs';
import { ok, issue } from './fake-gh.mjs';
import { prOf } from './fake-pulls.mjs';
import { repoRoutes } from './fake-repo.mjs';
import { PAGE, page, blocks, lines, SHELL, MODES, follow } from './doc-follow.mjs';

describe('the commands of tracker.md', () => {
  it('are all calls of the tracker CLI, one to a line', () => {
    expect(lines.length).toBeGreaterThan(10);
    expect(lines.filter((line) => !SHELL.test(line))).toEqual([]);
  });

  it.each(MODES)('run in order from nothing to a finished task, each one exiting 0: %s', async (mode) => {
    const { outcome, repo } = await follow(mode);
    expect(outcome.filter(({ code }) => code !== 0).map(({ line, out }) => `${line} -> ${out}`)).toEqual([]);
    expect(outcome.find(({ line }) => / finish /.test(line)).out).toMatch(/: done, PR #7 merged into main/);
    if (repo) expect(repo.issues.map(({ state }) => state)).toEqual(['open', 'closed', 'open']); // the RFC, task 1, task 2
  });

  it('name every command that the CLI lists', async () => {
    const { out } = await main([], (await boardCtx()).ctx);
    const listed = out.split('\n').flatMap((line) => /^ {2}([a-z-]+) {2,}\S/.exec(line)?.[1] ?? []);
    expect(listed.length).toBeGreaterThan(10);
    expect(listed.filter((name) => !new RegExp(`(\`|cli\\.mjs )${name}\\b`).test(page))).toEqual([]);
  });
});

describe('the facts of tracker.md that the code holds', () => {
  const unmerged = ok({ number: 9, merged: false, base: { ref: 'main' }, html_url: 'https://github.com/o/r/pull/9' });

  it('says the exit codes as the tracker gives them', async () => {
    expect(page).toContain('`0` fine, `1` refused, `2` could not run, `3` the tracker could not be asked');
    const board = await boardCtx({ gh: { 'GET issues/12': ok(issue(12)), 'GET pulls/9': unmerged } });
    const codes = [(await board.run('which')).code, (await board.run('finish', '12', '--pr', '9')).code, (await board.run('nope')).code];
    board.ctx.fetch = async () => { throw new Error('no board here'); };
    expect([...codes, (await board.run('check')).code]).toEqual([0, 1, 2, 3]);
  });

  it('says the lease and the address of the board as the code has them', () => {
    expect(page).toContain(`lease on a card lasts ${LEASE_MS / 60_000} minutes`);
    expect(page).toContain(DEFAULT_URL);
  });

  it('says that the project file refuses any other tracker or workers key', () => {
    expect(page).toMatch(/any other `tracker` key and any `workers` key is refused/);
    expect(page).toMatch(/project file takes `tracker\.provider`, `tracker\.integration` and `tracker\.issues`/);
    expect(() => resolveSettings({ project: { tracker: { other: 1 } } })).toThrow(/tracker\.other/);
    expect(() => resolveSettings({ project: { workers: { provider: 'subagent' } } })).toThrow(/workers/);
  });

  it('prints the reference and then the address for create-rfc and add-task, and the id of a comment first', async () => {
    const { outcome } = await follow(MODES[0]);
    const out = (word) => outcome.find(({ line }) => line.includes(` ${word} `)).out.split('\n');
    expect([out('create-rfc')[0], out('create-rfc')[1]]).toEqual([expect.stringMatching(/^t-/), expect.stringMatching(/^http/)]);
    expect(out('add-task')[0]).toMatch(/^s-/);
    expect(out('comment')[0]).not.toMatch(/^[ts]-/);
    expect(page).toMatch(/`create-rfc` and `add-task` print the reference on the first line/);
  });
});

describe('the settings of tracker.md', () => {
  it('are accepted: each yaml block as the user file, each json block as the project file', () => {
    const yaml = blocks('yaml').map((block) => parse(block));
    const json = blocks('json').map((block) => JSON.parse(block));
    expect(yaml.length + json.length).toBeGreaterThan(1);
    yaml.forEach((user) => expect(resolveSettings({ user }).provider).toMatch(/^(github|agentask)$/));
    expect(yaml.some((user) => user?.tracker?.integration === 'agentistics' && resolveSettings({ user }).mirrored)).toBe(true);
    json.forEach((project) => expect(resolveSettings({ project }).provider).toBe('agentask'));
  });

  it('name each key that the user file takes, and the supported versions as the code states them', () => {
    ['tracker.provider', 'tracker.integration', 'tracker.issues', 'tracker.agentask.url', 'workers.provider'].forEach((key) => expect(page).toContain(`\`${key}\``));
    expect(page).toContain(RANGE);
  });
});

describe('the hint sentence of tracker.md', () => {
  it('says that any of the three keys stops it, which is what which does', () => {
    expect(page).toContain('Setting `integration`, `issues` or `provider` anywhere');
    expect(page).not.toContain('Setting only `issues` does not');
  });
});

describe('the table of integration and issues in tracker.md', () => {
  const ROWS = [
    ['`none`', '`true`', { tracker: { integration: 'none', issues: true } }, 'issues alone'],
    ['`none`', 'not set', { tracker: { integration: 'none' } }, 'issues alone'],
    ['not set', 'not set', undefined, 'issues alone'],
    ['`agentistics`', '`true`', { tracker: { integration: 'agentistics', issues: true } }, 'the board, mirrored in issues'],
    ['`agentistics`', 'not set', { tracker: { integration: 'agentistics' } }, 'the board, mirrored in issues'],
    ['`agentistics`', '`false`', { tracker: { integration: 'agentistics', issues: false } }, 'the board alone'],
  ];
  const cells = page.split('\n').filter((line) => line.startsWith('|')).map((line) => line.split('|').slice(1, -1).map((cell) => cell.trim()));

  it.each(ROWS)('has the row %s, %s, and what it gets matches the code', (integration, issues, user, gets) => {
    expect(cells).toContainEqual([integration, issues, gets]);
    const { board, issues: on, mirrored } = resolveSettings({ user });
    expect(gets).toBe(mirrored ? 'the board, mirrored in issues' : board ? 'the board alone' : 'issues alone');
    expect(on).toBe(gets !== 'the board alone');
  });

  it('says that provider is the old key, read as both new ones, and that --tracker never mirrors', () => {
    expect(page).toMatch(/`provider` is the old key/);
    expect(page).toContain('`agentask` is `integration: agentistics` and `issues: false`');
    expect(page).toContain('`github` is `integration: none` and `issues: true`');
    expect(page).toMatch(/cannot sit next to `integration` or `issues` in one file/);
    expect(page).toMatch(/`--tracker` never turns mirroring on/);
  });
});

describe('Sending work upstream', () => {
  const section = page.split(/^## /m).find((part) => part.startsWith('Sending work upstream\n')) ?? '';

  it('is a short section, with no em dash', () => {
    expect(section).not.toBe('');
    expect(section.trimEnd().split('\n').length).toBeLessThanOrEqual(16);
    expect(section).not.toContain('\u2014');
  });

  it('shows what trailer --repo prints, and the three facts that the person needs', async () => {
    const printed = (await follow(MODES[0])).outcome.find(({ line }) => / trailer /.test(line) && line.includes('--repo up/proj')).out.split('\n')[0];
    expect(printed).toBe('Closes #7');
    expect(section).toContain(`\`${printed}\``);
    expect(section).toContain('without `.loopwright/` and `docs/rfcs/`');
    expect(section).toContain("upstream's own");
    expect(section).toMatch(/closing keyword[^.]*default branch/i);
  });
});

describe('the page', () => {
  it('is one page of fewer than 150 lines, with no em dash', () => {
    expect(page.split('\n').length).toBeLessThan(150);
    expect(page).not.toContain('\u2014');
  });

  it('links only to pages that exist', () => {
    const links = [...page.matchAll(/\]\(([^)#]+)(?:#[^)]*)?\)/g)].map(([, target]) => target).filter((target) => !/^https?:/.test(target));
    expect(links.length).toBeGreaterThan(0);
    expect(links.filter((target) => !existsSync(join(dirname(PAGE), target)))).toEqual([]);
  });

  it('says plainly that it was proven on a fake board and not yet on a real one', () => {
    expect(page).toMatch(/fake board/);
    expect(page).toMatch(/not yet (been )?(run|tried|proven)[^.]*real/i);
  });
});

describe('What lives where, with issues (A3)', () => {
  const rows = page.split('\n').filter((line) => line.startsWith('|')).map((line) => line.split('|').slice(1, -1).map((cell) => cell.trim()));
  const row = (name) => rows.find(([first]) => first === name) ?? [];

  it('has a column for the board with issues, and says what each row of it is', () => {
    expect(rows.find(([first]) => first === '')).toEqual(['', 'GitHub issues', 'Agentistics board', 'Board with issues']);
    expect(row('Status')[3]).toBe('open or closed, copied from the board');
    expect(row('PR link')[3]).toMatch(/`Closes #N` or `Part of #N` with the `Loopwright-Task` line/);
    ['Comments', 'Blockers and parent', 'Lease'].forEach((name) => expect(row(name)[3]).toMatch(/^the board only$/));
  });

  it('says that trailer prints both lines, as the code does', async () => {
    expect(page).toMatch(/`trailer` prints the lines for the PR body/);
    const { outcome } = await follow(MODES[1]);
    expect(outcome.find(({ line }) => / trailer /.test(line) && !line.includes('--repo')).out.split('\n')).toEqual(['Closes #2', expect.stringMatching(/^Loopwright-Task: agentask:s-/)]);
  });
});

describe('When one side is missing (A3): each case of the page is what the code does', () => {
  const section = page.split(/^## /m).find((part) => part.startsWith('When one side is missing\n')) ?? '';
  // The RFC is #1, One is #2, Two is #3.
  const scene = async (pulls = []) => {
    const repo = repoRoutes({ pulls });
    const board = await boardCtx({ tracker: 'integration: agentistics', repo });
    const made = await rfcWithTasks(board, 'One', 'Two');
    board.fake.addSession('sess-1');
    board.ctx.env.AGENTOP_MANAGED_ID = 'sess-1';
    return { board, repo, ...made };
  };
  const carrying = async () => {
    const probe = await scene();
    return scene([prOf(9, { merged: true, body: `Closes #2\nLoopwright-Task: agentask:${probe.tasks[0]}` })]);
  };
  const fresh = async () => {
    const repo = repoRoutes();
    const board = await boardCtx({ tracker: 'integration: agentistics', repo });
    const card = (await board.run('create-rfc', '--title', 'My RFC', '--body-file', board.file('The idea'))).out.split('\n')[0];
    const write = () => board.run('write', card, '--body-file', board.file('# My RFC\n\nThe plan.'));
    const task = () => board.run('add-task', card, '--title', 'One', '--body-file', board.file('Text of One'));
    return { repo, board, card, write, task };
  };
  const reconciled = async (prep) => {
    const made = await scene();
    prep(made);
    const before = writes(made.board).length;
    const result = await made.board.run('reconcile', made.rfc);
    return { ...made, result, wrote: writes(made.board).length - before };
  };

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
  const section = page.split(/^## /m).find((part) => part.startsWith('Try it on a real install\n')) ?? '';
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
