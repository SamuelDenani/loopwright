import { describe, it, expect } from 'vitest';
import { spawn, spawnSync } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { mkdtempSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { answer, fakeAgentop, HEALTHY, noAgentop } from '../support/fake-agentop.mjs';

const HERE = realpathSync(tmpdir());
const NAME = 'Vera · coder · #61 step 2 · d14';
const CLAUDE = ['session', 'claude', '--bg', '--json', '--role', 'worker', '--cwd', '/w', '--name', NAME, '--model', 'opus', '-p', 'Read it.'];

function machine() {
  const fake = fakeAgentop({}, { AGENTOP_MANAGED_ID: 'lead-1' }, realpathSync(mkdtempSync(join(tmpdir(), 'lw-fake-'))));
  const agentop = (...args) => {
    const { status, stdout, stderr } = spawnSync('agentop', args, { env: fake.env, encoding: 'utf8', cwd: HERE });
    return { status, stdout, stderr };
  };
  return { fake, agentop };
}

describe('the fake agentop, its machine', () => {
  it('has a PATH of its own folder alone, with node and git linked in, and the fake first', () => {
    const { fake, agentop } = machine();
    expect(fake.env.PATH.split(delimiter)).toHaveLength(1);
    expect(agentop('--version')).toMatchObject({ status: 0, stdout: 'agentop v2.275.0\n' });
    for (const program of ['node', 'git']) expect(spawnSync(program, ['--version'], { env: fake.env }).status).toBe(0);
    expect(spawnSync('gh', ['--version'], { env: fake.env }).error?.code).toBe('ENOENT');
  });

  it('records every call, with its cwd and the managed id', () => {
    const { fake, agentop } = machine();
    agentop('--version');
    agentop('nope');
    expect(fake.calls().map(({ args, cwd, managed }) => ({ args, cwd, managed }))).toEqual([
      { args: ['--version'], cwd: HERE, managed: 'lead-1' },
      { args: ['nope'], cwd: HERE, managed: 'lead-1' },
    ]);
  });

  it('exits 2 on an argument it does not know, so that a wrong flag fails a test', () => {
    const { agentop } = machine();
    for (const args of [['nope'], ['session', 'nope'], [...CLAUDE, '--force'], [...CLAUDE, '--shared-cwd'], [...CLAUDE, '--mode', 'plan'], [...CLAUDE, '--wait'], ['session', 'list', '--nope']]) {
      expect(agentop(...args).status).toBe(2);
    }
  });
});

describe('the fake agentop, with answers that a test dictates', () => {
  it('answers from the table first, as it said, and for the rest behaves as itself', () => {
    const fake = fakeAgentop({ '--version': answer('agentop v2.272.0\n'), 'session list --json': answer('<html>', 1, 'boom') });
    const run = (...args) => spawnSync('agentop', args, { env: fake.env, encoding: 'utf8' });
    expect(run('--version')).toMatchObject({ status: 0, stdout: 'agentop v2.272.0\n' });
    expect(run('session', 'list', '--json')).toMatchObject({ status: 1, stdout: '<html>', stderr: 'boom' });
    expect(run('session', 'kill', 'nobody').status).toBe(1);
  });

  it('is healthy with the table of HEALTHY, and with none', () => {
    for (const fake of [fakeAgentop(HEALTHY), fakeAgentop()]) {
      expect(spawnSync('agentop', ['--version'], { env: fake.env, encoding: 'utf8' }).stdout).toBe('agentop v2.275.0\n');
      expect(JSON.parse(spawnSync('agentop', ['session', 'list', '--json'], { env: fake.env, encoding: 'utf8' }).stdout)).toMatchObject({ sessions: [], unavailable: null });
    }
  });

  it('can be a machine with no agentop at all', () => {
    const machine = noAgentop({ AGENTOP_MANAGED_ID: 'x' });
    expect(spawnSync('agentop', ['--version'], { env: machine.env }).error?.code).toBe('ENOENT');
    expect(machine.calls()).toEqual([]);
  });
});

describe('the fake agentop, session claude', () => {
  it('starts a session: pretty JSON with the id and ready, one row in the list with the cwd and the label', () => {
    const { fake, agentop } = machine();
    const { status, stdout } = agentop(...CLAUDE);
    const started = JSON.parse(stdout);
    expect(status).toBe(0);
    expect(stdout).toContain('\n  "id"');
    expect(started).toEqual({ id: expect.any(String), harness: 'claude', label: NAME, taskId: null, subtaskId: null, folder: null, cwd: '/w', role: 'worker', warnings: [], configuration: { ready: true } });
    expect(fake.rows()).toEqual([expect.objectContaining({ id: started.id, cwd: '/w', label: NAME, status: 'running' })]);
    const listed = JSON.parse(agentop('session', 'list', '--json').stdout);
    expect(listed).toMatchObject({ attention: null, unavailable: null, sessions: [{ id: started.id, harness: 'claude', cwd: '/w', label: NAME, status: 'running' }] });
  });

  it('gives each session an id of its own, and files it under a task when it is told to', () => {
    const { fake, agentop } = machine();
    const ids = [CLAUDE, [...CLAUDE, '--task', 't-1', '--subtask', 's-2']].map((args) => JSON.parse(agentop(...args).stdout).id);
    expect(new Set(ids).size).toBe(2);
    expect(fake.rows()[1]).toMatchObject({ task: 't-1', subtask: 's-2' });
    expect(JSON.parse(agentop(...CLAUDE, '--task', 't-1', '--subtask', 's-2').stdout)).toMatchObject({ taskId: 't-1', subtaskId: 's-2' });
  });

  it('says not ready with exit 1, and the session did start', () => {
    const { fake, agentop } = machine();
    fake.set({ claude: 'not-ready' });
    const { status, stdout } = agentop(...CLAUDE);
    expect(status).toBe(1);
    expect(JSON.parse(stdout)).toMatchObject({ id: expect.any(String), configuration: { ready: false } });
    expect(fake.rows()).toHaveLength(1);
  });

  it.each([
    ['memory_budget', { code: 'memory_budget', refusal: expect.any(String), message: expect.any(String) }],
    ['top-tier-cap', { started: false, code: 'top-tier-cap', harness: 'claude', model: 'opus', running: 2, cap: 2, adding: 1, message: expect.any(String) }],
    ['cwd_shared_checkout', { started: false, code: 'cwd_shared_checkout', detail: expect.any(String) }],
  ])('refuses for %s before the start: exit 1, the JSON, no row', (claude, json) => {
    const { fake, agentop } = machine();
    fake.set({ claude });
    const { status, stdout } = agentop(...CLAUDE);
    expect(status).toBe(1);
    expect(JSON.parse(stdout)).toMatchObject(json);
    expect(fake.rows()).toEqual([]);
  });

});

describe('the fake agentop, when session claude does not start as it should', () => {
  it('can answer with text on stderr only, as a caller it does not know gets', () => {
    const { fake, agentop } = machine();
    fake.set({ claude: 'stderr-only' });
    const { status, stdout, stderr } = agentop(...CLAUDE);
    expect({ status, stdout }).toEqual({ status: 1, stdout: '' });
    expect(stderr).not.toBe('');
    expect(fake.rows()).toEqual([]);
  });

  it('can hang after the row is added, and the row is there while it hangs', async () => {
    const { fake, agentop } = machine();
    fake.set({ claude: 'hang', hangMs: 60_000 });
    const child = spawn('agentop', CLAUDE, { env: fake.env, stdio: 'ignore' });
    for (let waited = 0; fake.rows().length === 0 && waited < 20_000; waited += 25) await sleep(25);
    expect([fake.rows().length, child.exitCode]).toEqual([1, null]);
    expect(agentop('session', 'list', '--json').status).toBe(0);
    child.kill('SIGKILL');
  });
});

describe('the fake agentop, the list and the verbs', () => {
  it('shows the status and the activity that a test sets, and says unavailable, and fails', () => {
    const { fake, agentop } = machine();
    const { id } = JSON.parse(agentop(...CLAUDE).stdout);
    fake.set({ states: { [id]: { status: 'waiting-approval', activity: 'idle' } } });
    expect(JSON.parse(agentop('session', 'list', '--json').stdout).sessions[0]).toMatchObject({ status: 'waiting-approval', activity: 'idle' });
    fake.set({ unavailable: 'The daemon is starting.' });
    expect(JSON.parse(agentop('session', 'list', '--json').stdout)).toMatchObject({ unavailable: 'The daemon is starting.', sessions: expect.any(Array) });
    fake.set({ unavailable: null, listExit: 1 });
    expect(agentop('session', 'list', '--json').status).toBe(1);
  });

  it('kills a session it knows, and cannot confirm when it is told so', () => {
    const { fake, agentop } = machine();
    const { id } = JSON.parse(agentop(...CLAUDE).stdout);
    expect(agentop('session', 'kill', id)).toMatchObject({ status: 0, stdout: `Killed ${id}.\n` });
    expect(fake.rows()[0].status).toBe('closed');
    expect(agentop('session', 'kill', 'nobody').status).toBe(1);
    fake.set({ killExit: 1 });
    expect(agentop('session', 'kill', id).status).toBe(1);
  });

  it('only files a request to retire a session, as Agentistics 2.275.0 does: the row is still listed, and one that has ended is refused', () => {
    const { fake, agentop } = machine();
    const { id } = JSON.parse(agentop(...CLAUDE).stdout);
    const { status, stdout } = agentop('session', 'retire', id, '--json');
    expect(status).toBe(0);
    expect(JSON.parse(stdout)).toMatchObject({ id, retire: expect.any(Object), serverRunning: true });
    expect(fake.rows()[0].status).toBe('running');
    fake.set({ states: { [id]: { status: 'exited', activity: 'exited' } } });
    const ended = agentop('session', 'retire', id, '--json');
    expect(ended).toMatchObject({ status: 1, stdout: '' });
    expect(ended.stderr).toContain('has already ended');
  });
});
