import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { beforeAll, describe, it, expect } from 'vitest';
import { answer, fakeAgentop, HEALTHY, noAgentop } from '../support/fake-agentop.mjs';
import { SLOW, ledger, taskOf, warm } from './ledger-support.mjs';
import { git } from './support.mjs';
import { forget, open, settingsOf, starts, workerEvents, workerShop } from './worker-open-support.mjs';

beforeAll(warm, SLOW);

const MANAGED = { AGENTOP_MANAGED_ID: 'session-1' };
const write = (shop, path, text) => {
  mkdirSync(dirname(join(shop.wt, path)), { recursive: true });
  writeFileSync(join(shop.wt, path), text);
};

const link = (shop, name) => {
  renameSync(join(shop.wt, name), join(shop.wt, `${name}-real`));
  symlinkSync(join(shop.wt, `${name}-real`), join(shop.wt, name));
};

const AUTO = [
  ['its version is out of range', { '--version': answer('agentop v2.268.0\n') }, '2.268.0'],
  ['the list fails', { 'session list --json': answer('', 1, 'backend blocked') }, 'backend blocked'],
];

// Each step that can fail before the start: what to break, how to open, and what the refusal says.
const BEFORE_THE_START = [
  ['the setting says subagent', () => {}, { args: [], env: fakeAgentop({}, {}).env }, 'subagent'],
  ['agentop is not on the machine', () => {}, { env: noAgentop(MANAGED).env }, 'agentop is not on the PATH'],
  ...AUTO.map(([name, answers, said]) => [`opened by Agentistics, no flag: ${name}`, () => {}, { args: [], env: fakeAgentop({ ...HEALTHY, ...answers }, MANAGED).env }, said, true]),
  ['opened by Agentistics, no flag: agentop is not on the machine', () => {}, { args: [], env: noAgentop(MANAGED).env }, 'not on the PATH', true],
  ['the dispatch is not on the ledger', () => {}, { id: 'd9' }, 'there is no dispatch d9'],
  ['the task has no approval of its text now', (shop) => ledger(shop.root, 'tasks', { base: 'main', tasks: [taskOf(61, { title: 'Changed' })] }), {}, 'changed after it was approved'],
  ['it runs in the main checkout', () => {}, { root: 'main' }, 'linked worktree'],
  ['the worktree is on another branch', (shop) => git(shop.wt, 'checkout', '-q', '-b', 'other'), {}, 'task/61-'],
  ['the agent file is not there', (shop) => forget(shop, '.claude/agents/coder.md'), {}, '.claude/agents/coder.md'],
  ['the packages of .loopwright are not installed', (shop) => forget(shop, '.loopwright/node_modules'), {}, 'npm ci --prefix .loopwright'],
  ['the id is of a dispatch that came back', () => {}, { id: 'd1', reviewed: true }, 'is not open: it came back done'],
  ['git tracks a file under the run folder', (shop) => {
    write(shop, '.loopwright/run/old/x.txt', 'x');
    git(shop.wt, 'add', '-f', '.loopwright/run/old/x.txt');
  }, {}, 'tracked by git'],
  ['the run folder of this dispatch is not ours', (shop) => write(shop, '.loopwright/run/d1/notes.txt', 'mine'), {}, '.loopwright/run/d1'],
  ['a .gitignore negates the run folder', (shop) => write(shop, '.gitignore', '!/.loopwright/run/\n'), {}, 'not ignored by git'],
  ['a .gitignore negates the settings file', (shop) => write(shop, '.gitignore', '!/.claude/settings.local.json\n'), {}, 'not ignored by git'],
  ['.claude is a link', (shop) => link(shop, '.claude'), {}, '.claude is a symbolic link'],
  ['.loopwright is a link', (shop) => link(shop, '.loopwright'), {}, '.loopwright is a symbolic link'],
  ['.loopwright/run is a dangling link', (shop) => symlinkSync(join(shop.wt, 'nowhere'), join(shop.wt, '.loopwright/run')), {}, '.loopwright/run is a symbolic link'],
  ['the settings file is a dangling link', (shop) => symlinkSync(join(shop.wt, 'nowhere'), join(shop.wt, '.claude/settings.local.json')), {}, `${'.claude/settings.local.json'} is a symbolic link`],
  ['git tracks the settings file', (shop) => {
    write(shop, '.claude/settings.local.json', '{}');
    git(shop.wt, 'add', '-f', '.claude/settings.local.json');
  }, {}, 'tracked by git'],
];

describe('a refusal before the start (A2)', () => {
  it.each(BEFORE_THE_START)('%s: no session, nothing written by this call, no worker line', async (_name, breakIt, { id = 'd1', args, root, env, reviewed } = {}, said, why) => {
    const shop = await workerShop({ reviewers: reviewed ? 1 : 0 });
    await breakIt(shop);
    const had = existsSync(settingsOf(shop));
    const hadRun = existsSync(join(shop.wt, '.loopwright/run'));
    const { code, out } = await open(shop, id, { args, root: root === 'main' ? shop.root : shop.wt, env });
    expect(code).toBe(1);
    expect(out).toMatch(/^REFUSED worker-(open|check): /);
    expect(out).toContain(said);
    if (why) for (const part of ['Agentistics opened this session', '--workers subagent', '~/.loopwright/config.yml']) expect(out).toContain(part);
    expect(starts(shop)).toEqual([]);
    expect(workerEvents(shop)).toEqual([]);
    expect(existsSync(join(shop.wt, '.loopwright/run'))).toBe(hadRun);
    expect(existsSync(settingsOf(shop))).toBe(had);
  });

  it('says every gap at once', async () => {
    const shop = await workerShop();
    forget(shop, '.claude/agents/coder.md');
    forget(shop, '.loopwright/node_modules');
    expect((await open(shop)).out.split('\n')).toHaveLength(2);
  });
});

describe('a refusal that comes from a throw', () => {
  it('takes away what was written, and says exit 2', async () => {
    const shop = await workerShop();
    const exclude = git(shop.wt, 'rev-parse', '--path-format=absolute', '--git-path', 'info/exclude').trim();
    rmSync(exclude, { force: true });
    mkdirSync(exclude);
    expect((await open(shop)).code).toBe(2);
    expect(existsSync(join(shop.wt, '.loopwright/run'))).toBe(false);
    expect(existsSync(settingsOf(shop))).toBe(false);
    expect(starts(shop)).toEqual([]);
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

describe('a session that is a worker', () => {
  const asWorker = async () => {
    const shop = await workerShop({ steps: 2 });
    expect((await open(shop, 'd1')).code).toBe(0);
    const session = workerEvents(shop).find(({ state }) => state === 'opened').session;
    return { shop, env: { ...shop.env, AGENTOP_MANAGED_ID: session } };
  };

  it.each([[[]], [['--workers', 'agentistics']], [['--workers', 'subagent']]])('refuses %j, saying whose session it is, and starts nothing', async (args) => {
    const { shop, env } = await asWorker();
    const { code, out } = await open(shop, 'd2', { args, env });
    expect(code).toBe(1);
    expect(out).toMatch(/^REFUSED worker-open: /);
    expect(out).toContain('session of worker d1');
    expect(out).toContain('a worker opens no other');
    expect(out).not.toContain('opened as a subagent');
    expect(starts(shop)).toHaveLength(1);
    expect(workerEvents(shop).filter(({ dispatch }) => dispatch === 'd2')).toEqual([]);
  });

  it('does not refuse a managed session that is not on the ledger', async () => {
    const shop = await workerShop({ steps: 2 });
    const { code, out } = await open(shop, 'd2', { env: { ...shop.env, AGENTOP_MANAGED_ID: 'somebody-else' } });
    expect(out).toContain('d2 opened');
    expect(code).toBe(0);
  });
});
