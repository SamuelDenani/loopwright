/**
 * docs/loopwright/tracker.md is one page that a person follows from nothing to a finished task.
 * These tests follow it too: the commands in its bash blocks are run, in order, against the fake board.
 */
import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { parse } from 'yaml';
import { main } from '../../tracker/cli.mjs';
import { RANGE } from '../../tracker/lib/agentistics-version.mjs';
import { resolveSettings } from '../../tracker/lib/settings.mjs';
import { boardCtx } from './board-ctx.mjs';
import { ok } from './fake-gh.mjs';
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
    if (command === 'trailer') trailer = first;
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

describe('the settings of tracker.md', () => {
  it('are accepted: each yaml block as the user file, each json block as the project file', () => {
    const yaml = blocks('yaml').map((block) => parse(block));
    const json = blocks('json').map((block) => JSON.parse(block));
    expect(yaml.length + json.length).toBeGreaterThan(1);
    yaml.forEach((user) => expect(resolveSettings({ user }).provider).toMatch(/^(github|agentask)$/));
    json.forEach((project) => expect(resolveSettings({ project }).provider).toBe('agentask'));
  });

  it('name each key that the user file takes, and the supported versions as the code states them', () => {
    ['tracker.provider', 'tracker.agentask.url', 'workers.provider'].forEach((key) => expect(page).toContain(`\`${key}\``));
    expect(page).toContain(RANGE);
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
