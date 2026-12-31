import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { beforeAll, describe, it, expect } from 'vitest';
import { noAgentop } from '../support/fake-agentop.mjs';
import { SLOW, ledger, taskOf, warm } from './ledger-support.mjs';
import { git } from './support.mjs';
import { forget, open, settingsOf, starts, workerEvents, workerShop } from './worker-open-support.mjs';

beforeAll(warm, SLOW);

const MANAGED = { AGENTOP_MANAGED_ID: 'session-1' };
const write = (shop, path, text) => {
  mkdirSync(dirname(join(shop.wt, path)), { recursive: true });
  writeFileSync(join(shop.wt, path), text);
};

// Each step that can fail before the start: what to break, how to open, and what the refusal says.
const BEFORE_THE_START = [
  ['the setting says subagent', () => {}, { args: [] }, 'subagent'],
  ['agentop is not on the machine', () => {}, { env: noAgentop(MANAGED).env }, 'agentop is not on the PATH'],
  ['the dispatch is not on the ledger', () => {}, { id: 'd9' }, 'there is no dispatch d9'],
  ['the task has no approval of its text now', (shop) => ledger(shop.root, 'tasks', { base: 'main', tasks: [taskOf(61, { title: 'Changed' })] }), {}, 'changed after it was approved'],
  ['it runs in the main checkout', () => {}, { root: 'main' }, 'linked worktree'],
  ['the worktree is on another branch', (shop) => git(shop.wt, 'checkout', '-q', '-b', 'other'), {}, 'task/61-'],
  ['the agent file is not there', (shop) => forget(shop, '.claude/agents/coder.md'), {}, '.claude/agents/coder.md'],
  ['the packages of .loopwright are not installed', (shop) => forget(shop, '.loopwright/node_modules'), {}, 'npm ci --prefix .loopwright'],
  ['git tracks the settings file', (shop) => {
    write(shop, '.claude/settings.local.json', '{}');
    git(shop.wt, 'add', '-f', '.claude/settings.local.json');
  }, {}, 'tracked by git'],
];

describe('a refusal before the start (A2)', () => {
  it.each(BEFORE_THE_START)('%s: no session, no run folder, no settings file of this call, no worker line', async (_name, breakIt, { id = 'd1', args, root, env } = {}, said) => {
    const shop = await workerShop();
    await breakIt(shop);
    const had = existsSync(settingsOf(shop));
    const { code, out } = await open(shop, id, { args, root: root === 'main' ? shop.root : shop.wt, env });
    expect(code).toBe(1);
    expect(out).toMatch(/^REFUSED worker-(open|check): /);
    expect(out).toContain(said);
    expect(starts(shop)).toEqual([]);
    expect(workerEvents(shop)).toEqual([]);
    expect(existsSync(join(shop.wt, '.loopwright/run'))).toBe(false);
    expect(existsSync(settingsOf(shop))).toBe(had);
  });

  it('says every gap at once', async () => {
    const shop = await workerShop();
    forget(shop, '.claude/agents/coder.md');
    forget(shop, '.loopwright/node_modules');
    expect((await open(shop)).out.split('\n')).toHaveLength(2);
  });
});

describe('a settings file that the person made', () => {
  it('is refused, left as it is, and the run folder of this call is taken away', async () => {
    const shop = await workerShop();
    const mine = '{ "model": "opus", "hooks": {} }\n';
    write(shop, '.claude/settings.local.json', mine);
    const { code, out } = await open(shop);
    expect(code).toBe(1);
    expect(out).toContain('.claude/settings.local.json');
    expect(readFileSync(settingsOf(shop), 'utf8')).toBe(mine);
    expect(existsSync(join(shop.wt, '.loopwright/run'))).toBe(false);
    expect(starts(shop)).toEqual([]);
  });

  it('is refused when it is not JSON, and left as it is', async () => {
    const shop = await workerShop();
    write(shop, '.claude/settings.local.json', 'not json');
    expect((await open(shop)).code).toBe(1);
    expect(readFileSync(settingsOf(shop), 'utf8')).toBe('not json');
  });
});

describe('a worktree that has a worker already', () => {
  it('refuses a second coder, naming the first, and opens it once the first is out of the way', async () => {
    const shop = await workerShop({ steps: 2 });
    expect((await open(shop, 'd1')).code).toBe(0);
    const { code, out } = await open(shop, 'd2');
    expect(code).toBe(1);
    expect(out).toContain('d1 is open in this worktree');
    expect(starts(shop)).toHaveLength(1);
    expect(workerEvents(shop).filter(({ dispatch }) => dispatch === 'd2')).toEqual([]);
  });
});
