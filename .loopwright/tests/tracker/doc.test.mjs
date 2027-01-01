/**
 * docs/loopwright/tracker.md is one page that a person follows from nothing to a finished task.
 * These tests follow it too: the commands in its bash blocks are run, in order, against the fake board.
 */
import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { parse } from 'yaml';
import { main } from '../../tracker/cli.mjs';
import { LEASE_MS } from '../../tracker/adapters/agentask-lease.mjs';
import { RANGE } from '../../tracker/lib/agentistics-version.mjs';
import { DEFAULT_URL, resolveSettings } from '../../tracker/lib/settings.mjs';
import { boardCtx } from './board-ctx.mjs';
import { ok, issue } from './fake-gh.mjs';
import { LIST, prOf } from './fake-pulls.mjs';

const ROOT = resolve(import.meta.dirname, '../../..');
const PAGE = join(ROOT, 'docs/loopwright/tracker.md');
const page = readFileSync(PAGE, 'utf8');

const blocks = (lang) => [...page.matchAll(new RegExp(`^\`\`\`${lang}\\n([\\s\\S]*?)^\`\`\``, 'gm'))].map(([, body]) => body);
const SHELL = /^node \.loopwright\/tracker\/cli\.mjs (.+)$/;
const lines = blocks('bash').flatMap((block) => block.split('\n')).filter((line) => line.trim() && !line.startsWith('#'));
const words = (line) => (line.match(/"[^"]*"|\S+/g) ?? []).map((word) => word.replace(/^"|"$/g, ''));

// The page says: the first line a command prints is the reference to use in the lines after it.
const FILLED = { add: 'add-task', rfc: 'create-rfc' };

// The page tells a person to write each text in a file first: the test writes one the first time a name is used.
function textFile(root, name) {
  const path = join(root, name);
  if (!existsSync(path)) writeFileSync(path, `Text of ${name}\n`);
  return path;
}

async function follow() {
  let trailer = '';
  const pull = { merged: true, base: 'main' };
  const board = await boardCtx({ gh: {
    'GET pulls/7': () => ok({ number: 7, merged: pull.merged, base: { ref: pull.base }, html_url: 'https://github.com/o/r/pull/7', body: trailer }),
    'GET repos/up/proj/issues/7': ok(issue(7)),
    [`GET ${LIST}1`]: () => ok([prOf(7, { merged: true, body: trailer })]),
  } });
  board.fake.addSession('sess-1');
  board.ctx.env.AGENTOP_MANAGED_ID = 'sess-1';
  const filled = { rfc: '', 'task-1': '', 'task-2': '' };
  const outcome = [];
  for (const line of lines) {
    const [command, ...args] = words(SHELL.exec(line)?.[1] ?? line);
    const argv = [command, ...args].map((word) => filled[word.replace(/^<|>$/g, '')] ?? word);
    const at = argv.indexOf('--body-file') + 1;
    if (at) argv[at] = textFile(board.ctx.root, argv[at]);
    const result = await board.run(...argv);
    outcome.push({ line, code: result.code, out: result.out });
    const first = result.out.split('\n')[0];
    if (command === FILLED.rfc) filled.rfc = first;
    if (command === FILLED.add) filled[filled['task-1'] ? 'task-2' : 'task-1'] = first;
    if (command === 'trailer' && !args.includes('--repo')) trailer = first;
  }
  return outcome;
}

describe('the commands of tracker.md', () => {
  it('are all calls of the tracker CLI, one to a line', () => {
    expect(lines.length).toBeGreaterThan(10);
    expect(lines.filter((line) => !SHELL.test(line))).toEqual([]);
  });

  it('run in order from nothing to a finished task, each one exiting 0', async () => {
    const outcome = await follow();
    expect(outcome.filter(({ code }) => code !== 0).map(({ line, out }) => `${line} -> ${out}`)).toEqual([]);
    expect(outcome.find(({ line }) => / finish /.test(line)).out).toMatch(/: done, PR #7 merged into main/);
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
    const outcome = await follow();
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
    const printed = (await follow()).find(({ line }) => / trailer /.test(line) && line.includes('--repo up/proj')).out.split('\n')[0];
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
