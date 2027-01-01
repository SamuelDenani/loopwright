import { readFileSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, it, expect } from 'vitest';
import { HOOK_COMMAND, HOOK_MATCHER } from '../../loop/lib/worker/guard.mjs';
import { RFC, SLOW, status, warm } from './ledger-support.mjs';
import { callLoop, git } from './support.mjs';
import { clean, open, readSettings, runOf, settingsOf, starts, workerEvents, workerShop } from './worker-open-support.mjs';

beforeAll(warm, SLOW);

const dispatchEvent = (shop, id) => shop.ledgerEvents().find((event) => event.type === 'dispatch' && event.id === id);

describe('loop worker open, a coder (A1)', () => {
  it('starts one session with the exact arguments, the model of the dispatch, and none of the forbidden flags', async () => {
    const shop = await workerShop();
    const { code, out } = await open(shop);
    const { model } = dispatchEvent(shop, 'd1');
    expect({ code, out }).toEqual({ code: 0, out: 'd1 opened as session fake-1' });
    expect(starts(shop)).toEqual([[
      'session', 'claude', '--bg', '--json', '--role', 'worker', '--cwd', realpathSync(shop.wt), '--name', 'Vera · coder · #61 step 1 · d1',
      '--model', model, '-p', 'Read .loopwright/run/d1/prompt.md and carry it out.',
    ]]);
    expect(starts(shop).flat().filter((arg) => ['--force', '--shared-cwd', '--mode', '--wait'].includes(arg))).toEqual([]);
  });

  it('with no flag and no user file, a session that Agentistics opened opens the dispatch', async () => {
    const shop = await workerShop();
    expect(await open(shop, 'd1', { args: [] })).toEqual({ code: 0, out: 'd1 opened as session fake-1' });
    expect(starts(shop)).toHaveLength(1);
  });
});

describe('what loop worker open writes and says', () => {
  it('writes the settings of Claude Code, the prompt with the way to hand it in, and dispatch.json', async () => {
    const shop = await workerShop();
    await open(shop);
    expect(readSettings(shop)).toEqual({
      agent: 'coder',
      permissions: { deny: ['Agent', 'Task', 'Workflow'] },
      hooks: { PreToolUse: [{ matcher: HOOK_MATCHER, hooks: [{ type: 'command', command: HOOK_COMMAND }] }] },
    });
    const prompt = readFileSync(join(runOf(shop), 'prompt.md'), 'utf8');
    expect(prompt.startsWith(readFileSync(dispatchEvent(shop, 'd1').prompt, 'utf8'))).toBe(true);
    expect(prompt).toContain('node .loopwright/loop/cli.mjs worker return d1 --input -');
    expect(JSON.parse(readFileSync(join(runOf(shop), 'dispatch.json'), 'utf8'))).toEqual({ rfc: RFC, task: 61, dispatch: 'd1', role: 'coder' });
  });

  it('writes opening, then opened with the id, both with the real path of the worktree', async () => {
    const shop = await workerShop();
    await open(shop);
    expect(workerEvents(shop).map(({ state, session, cwd }) => ({ state, session, cwd }))).toEqual([
      { state: 'opening', session: undefined, cwd: realpathSync(shop.wt) }, { state: 'opened', session: 'fake-1', cwd: realpathSync(shop.wt) },
    ]);
  });

  it('says the same session again for a dispatch that is opened already, and opens nothing', async () => {
    const shop = await workerShop();
    await open(shop);
    expect(await open(shop)).toEqual({ code: 0, out: 'd1 opened as session fake-1' });
    expect(starts(shop)).toHaveLength(1);
    expect(workerEvents(shop)).toHaveLength(2);
    expect((await callLoop(['status', '--rfc', String(RFC)], { root: shop.wt, home: shop.home })).out).toContain('opened as session fake-1');
  });

  it('says in a note that the session is not ready, and still counts it as opened', async () => {
    const shop = await workerShop();
    shop.fake.set({ claude: 'not-ready' });
    const { code, out } = await open(shop);
    expect(code).toBe(0);
    expect(out).toContain('opened as session fake-1');
    expect(out).toContain('not ready');
  });
});

describe('loop worker open, a reviewer (A1)', () => {
  it('has its own model, may not edit, and runs as the reviewer agent', async () => {
    const shop = await workerShop({ reviewers: 1 });
    expect((await open(shop, 'd2')).code).toBe(0);
    const [args] = starts(shop);
    expect(args[args.indexOf('--model') + 1]).toBe(dispatchEvent(shop, 'd2').model);
    expect(args.join(' ')).toContain('· reviewer ·');
    expect(readSettings(shop)).toMatchObject({ agent: 'reviewer', permissions: { deny: ['Agent', 'Task', 'Workflow', 'Edit', 'Write', 'NotebookEdit'] } });
  });
});

describe('loop worker open, a machine with no room (A4)', () => {
  it.each([['memory_budget', 'cannot hold another'], ['top-tier-cap', 'the cap']])('%s: the dispatch waits, nothing is left behind, and a later call opens it', async (mode, said) => {
    const shop = await workerShop();
    shop.fake.set({ claude: mode });
    const { code, out } = await open(shop);
    expect(code).toBe(1);
    expect(out).toMatch(new RegExp(`^REFUSED worker-open: .*${said}.* run the same command again`, 's'));
    expect(workerEvents(shop).map(({ state }) => state)).toEqual(['opening', 'waiting']);
    expect(clean(shop)).toBe(true);
    expect((await callLoop(['status', '--rfc', String(RFC)], { root: shop.wt, home: shop.home })).out).toContain('waits for room:');
    shop.fake.set({ claude: 'ok' });
    expect(await open(shop)).toEqual({ code: 0, out: 'd1 opened as session fake-1' });
    expect(workerEvents(shop).map(({ state }) => state)).toEqual(['opening', 'waiting', 'opening', 'opened']);
    expect((await status(shop.root)).tasks[0].open[0].worker).toMatchObject({ state: 'opened', session: 'fake-1' });
  });

  it('any other refusal is a failure, with its message, and leaves nothing behind', async () => {
    const shop = await workerShop();
    shop.fake.set({ claude: 'cwd_shared_checkout' });
    const { code, out } = await open(shop);
    expect(code).toBe(1);
    expect(out).toContain('needs a worktree of its own');
    expect(workerEvents(shop).map(({ state }) => state)).toEqual(['opening', 'failed']);
    expect(clean(shop)).toBe(true);
  });
});

describe('what git sees of the worktree afterwards (A3)', () => {
  it('git add -A and a commit carry neither the settings file nor the run folder, and the status is clean', async () => {
    const shop = await workerShop();
    await open(shop);
    git(shop.wt, 'add', '-A');
    git(shop.wt, 'commit', '-q', '--allow-empty', '-m', 'all of it');
    const files = git(shop.wt, 'show', '--stat', '--name-only', '--format=', 'HEAD');
    expect(files).not.toContain('settings.local.json');
    expect(files).not.toContain('.loopwright/run');
    expect(git(shop.wt, 'status', '--porcelain')).toBe('');
    expect(git(shop.wt, 'ls-files', settingsOf(shop))).toBe('');
  });

  it('puts each of the two paths in info/exclude once, however many times it opens', async () => {
    const shop = await workerShop();
    shop.fake.set({ claude: 'memory_budget' });
    await open(shop);
    shop.fake.set({ claude: 'ok' });
    await open(shop);
    const lines = readFileSync(git(shop.wt, 'rev-parse', '--path-format=absolute', '--git-path', 'info/exclude').trim(), 'utf8').split('\n');
    expect(lines.filter((line) => line.includes('settings.local.json'))).toHaveLength(1);
    expect(lines.filter((line) => line.includes('.loopwright/run'))).toHaveLength(1);
  });
});
