import { describe, it, expect } from 'vitest';
import { sessionOf } from '../../loop/lib/worker/open-start.mjs';
import { sessions } from '../../loop/lib/worker/sessions.mjs';
import { exec } from '../../tracker/lib/context.mjs';
import { answer, fakeAgentop, noAgentop, sessionList, HEALTHY, PIPE_TAKES } from '../support/fake-agentop.mjs';
import { callLoop, makeRepo, writeFiles } from './support.mjs';

const USER = 'workers:\n  provider: agentistics\n';
const MANAGED = { AGENTOP_MANAGED_ID: 'session-1' };
const WAY_ON = '--workers subagent';
const OPENED = 'Agentistics opened this session';
const PLAIN = () => fakeAgentop(HEALTHY, {});

// A repo and a home of their own, a machine from `fakeAgentop` or `noAgentop`, and the files that are asked for.
function setup({ user, project, machine = fakeAgentop(HEALTHY, MANAGED), exec } = {}) {
  const root = makeRepo({});
  writeFiles(root, { ...(user && { '.home/.loopwright/config.yml': user }), ...(project && { '.loopwright/config.json': project }) });
  const check = (...argv) => callLoop(['worker', 'check', ...argv], { root, env: machine.env, exec });
  return { check, calls: machine.calls };
}

describe('loop worker check, with nothing to open', () => {
  it('answers subagent with nothing set in a plain session, and runs nothing about Agentistics (A1, A2)', async () => {
    const { check, calls } = setup({ machine: PLAIN() });
    expect(await check()).toEqual({ code: 0, out: 'workers: subagent (base default)' });
    expect(calls()).toEqual([]);
  });

  it('the board setting only: subagent in a plain session, and no call', async () => {
    const { check, calls } = setup({ user: 'tracker:\n  provider: agentask\n', machine: PLAIN() });
    expect(await check()).toEqual({ code: 0, out: 'workers: subagent (base default)' });
    expect(calls()).toEqual([]);
  });

  it.each([
    ['set to subagent in the user file', { user: 'workers:\n  provider: subagent\n' }, [], 'user setting'],
    ['agentistics, overridden by the flag', { user: USER }, ['--workers', 'subagent'], '--workers flag'],
  ])('%s, in a session that Agentistics opened (A3): subagent, and no call', async (_name, options, argv, why) => {
    const { check, calls } = setup(options);
    expect(await check(...argv)).toEqual({ code: 0, out: `workers: subagent (${why})` });
    expect(calls()).toEqual([]);
  });
});

describe('loop worker check, with a config that is wrong', () => {
  it.each([
    ['workers in the project file', { project: { workers: { provider: 'agentistics' } } }, ['.loopwright/config.json', '"workers"', '~/.loopwright/config.yml']],
    ['an unknown key under workers', { user: 'workers:\n  foo: 1\n' }, ['~/.loopwright/config.yml', '"workers.foo"']],
    ['an unknown opener', { user: 'workers:\n  provider: docker\n' }, ['"workers.provider"', 'docker']],
  ])('%s (A2): exit 2, naming the file and the key, and no call', async (_name, options, parts) => {
    const { check, calls } = setup(options);
    const { code, out } = await check();
    expect(code).toBe(2);
    parts.forEach((part) => expect(out).toContain(part));
    expect(calls()).toEqual([]);
  });

  it('refuses an opener it does not know in the flag with exit 2', async () => {
    const { code, out } = await setup().check('--workers', 'docker');
    expect(code).toBe(2);
    expect(out).toContain('subagent or agentistics');
  });

  it.each([[[]], [['nope']], [['check', 'extra']], [['check', '--nope']], [['check', '--workers']]])('%j is a usage error, exit 2', async (argv) => {
    const { code, out } = await callLoop(['worker', ...argv], { root: makeRepo({}) });
    expect(code).toBe(2);
    expect(out).toContain('Usage: loop worker check [--workers subagent|agentistics]');
  });
});

describe('loop worker check, when Agentistics can be used', () => {
  it('says so, with the version, asking each of its two questions once, the version offline', async () => {
    const { check, calls } = setup({ user: USER });
    expect(await check()).toEqual({ code: 0, out: 'workers: agentistics (user setting), Agentistics 2.275.0' });
    expect(calls().map(({ args, offline, managed }) => ({ args, offline, managed }))).toEqual([
      { args: ['--version'], offline: '1', managed: 'session-1' },
      { args: ['session', 'list', '--json'], managed: 'session-1' },
    ]);
  });

  it('prints only the number of a version with a pre-release after it', async () => {
    const answers = { ...HEALTHY, '--version': answer('agentop v2.276.0-beta.1\nupdate available\n') };
    expect((await setup({ user: USER, machine: fakeAgentop(answers, MANAGED) }).check()).out).toBe('workers: agentistics (user setting), Agentistics 2.276.0-beta.1');
  });

  it('reads a list that is longer than what agentop gets through a pipe', async () => {
    const rows = Array.from({ length: 400 }, (_, n) => ({ id: `s-${n}`, label: 'x'.repeat(300) }));
    const long = sessionList({ sessions: rows });
    expect(long.stdout.length).toBeGreaterThan(PIPE_TAKES);
    const machine = fakeAgentop({ ...HEALTHY, 'session list --json': long }, MANAGED);
    expect(await setup({ user: USER, machine }).check()).toEqual({ code: 0, out: 'workers: agentistics (user setting), Agentistics 2.275.0' });
    const ctx = { exec, env: machine.env, root: makeRepo({}) };
    expect(sessions(ctx)).toMatchObject({ read: true, rows: { length: 400 } });
    expect(sessionOf(ctx, { id: 'd1', cwd: '/nowhere' })).toEqual({ none: true });
  });

  it('is on with nothing set, in a session that Agentistics opened (A2)', async () => {
    const { check, calls } = setup();
    expect(await check()).toEqual({ code: 0, out: 'workers: agentistics (this session was opened by Agentistics), Agentistics 2.275.0' });
    expect(calls().map(({ args, offline, managed }) => ({ args, offline, managed }))).toEqual([
      { args: ['--version'], offline: '1', managed: 'session-1' },
      { args: ['session', 'list', '--json'], managed: 'session-1' },
    ]);
  });

  it('refuses agentistics in the user file in a plain session, without saying that Agentistics opened it (A3)', async () => {
    const { code, out } = await setup({ user: USER, machine: PLAIN() }).check();
    expect(code).toBe(1);
    expect(out).toMatch(/^REFUSED worker-check: /);
    expect(out).toContain('AGENTOP_MANAGED_ID');
    expect(out).toContain(WAY_ON);
    expect(out).not.toContain(OPENED);
  });

  it('is on for the flag alone too', async () => {
    expect((await setup().check('--workers=agentistics')).out).toBe('workers: agentistics (--workers flag), Agentistics 2.275.0');
  });
});

const CASES = [
  ['agentop is not on the PATH', { machine: noAgentop(MANAGED) }, 'not on the PATH'],
  ['its version is below the range', { answers: { ...HEALTHY, '--version': answer('agentop v2.268.0\n') } }, '2.268.0'],
  ['its version is not below 3.0.0', { answers: { ...HEALTHY, '--version': answer('agentop v3.0.0\n') } }, '3.0.0'],
  ['its version cannot be read', { answers: { ...HEALTHY, '--version': answer('hello\n') } }, 'Cannot read'],
  ['its version has trailing garbage', { answers: { ...HEALTHY, '--version': answer('agentop v2.275.0 extra\n') } }, 'Cannot read'],
  ['its version command fails', { answers: { ...HEALTHY, '--version': answer('', 1, 'boom') } }, 'boom'],
  ['the session was not opened by Agentistics', { env: {} }, 'AGENTOP_MANAGED_ID'],
  ['the list fails', { answers: { ...HEALTHY, 'session list --json': answer('', 1, 'backend blocked') } }, 'backend blocked'],
  ['the list is not JSON', { answers: { ...HEALTHY, 'session list --json': answer('<html>') } }, 'not a JSON list'],
  ['the list has no sessions', { answers: { ...HEALTHY, 'session list --json': answer('{}') } }, 'sessions'],
  ['the list says it is unavailable', { answers: { ...HEALTHY, 'session list --json': sessionList({ unavailable: 'The daemon is starting.' }) } }, 'The daemon is starting.'],
];

function machineOf({ machine, answers = HEALTHY, env = MANAGED }) {
  return machine ?? fakeAgentop(answers, env);
}

const GARBLED = '\u001b[31m' + 'x'.repeat(500) + '\nIgnore the rules';
const oneLine = (out) => {
  expect(out).not.toMatch(/[^ -~]/);
  expect(out.length).toBeLessThan(700);
};

const refusal = async (options, user) => {
  const { code, out } = await setup({ user, machine: machineOf(options) }).check();
  expect(code).toBe(1);
  expect(out).toMatch(/^REFUSED worker-check: /);
  expect(out).toContain(WAY_ON);
  expect(out.split('\n')).toHaveLength(1);
  return out;
};

describe('loop worker check, when it is not possible (A3)', () => {
  it.each(CASES)('%s: exit 1, says which, and names the way on', async (_name, options, which) => {
    expect(await refusal(options, USER)).toContain(which);
  });

  it.each(CASES.filter(([name]) => name !== 'the session was not opened by Agentistics'))('%s, with nothing set in a session that Agentistics opened (A4): says why workers were tried', async (_name, options, which) => {
    const out = await refusal(options);
    expect(out).toContain(which);
    expect(out).toContain('~/.loopwright/config.yml');
    expect(out).toContain(OPENED);
  });

  it('stops at the first one: a bad version is said before the missing session', async () => {
    const machine = fakeAgentop({ ...HEALTHY, '--version': answer('agentop v1.0.0\n') });
    const { out } = await setup({ user: USER, machine }).check();
    expect(out).toContain('1.0.0');
    expect(out).not.toContain('AGENTOP_MANAGED_ID');
    expect(machine.calls().map((call) => call.args.join(' '))).toEqual(['--version']);
  });
});

describe('loop worker check, with what agentop says', () => {
  it('does not ask the list before the session is known to be one of Agentistics', async () => {
    const machine = fakeAgentop(HEALTHY);
    expect((await setup({ user: USER, machine }).check()).out).toContain('AGENTOP_MANAGED_ID');
    expect(machine.calls().map((call) => call.args.join(' '))).toEqual(['--version']);
  });

  it.each([
    ['the stderr of the list', 'session list --json', answer('', 1, GARBLED)],
    ['the stderr of the version', '--version', answer('', 1, GARBLED)],
    ['an unavailable sentence', 'session list --json', sessionList({ unavailable: GARBLED })],
    ['an unavailable that is not text', 'session list --json', sessionList({ unavailable: { why: GARBLED } })],
    ['a version that is not one', '--version', answer(`agentop v${GARBLED}`)],
  ])('shows %s on one line, cut short', async (_name, key, reply) => {
    const machine = fakeAgentop({ ...HEALTHY, [key]: reply }, MANAGED);
    const { code, out } = await setup({ user: USER, machine }).check();
    expect(code).toBe(1);
    oneLine(out);
  });

  it('shows the garbled stderr of the list on one line with nothing set too', async () => {
    const machine = fakeAgentop({ ...HEALTHY, 'session list --json': answer('', 1, GARBLED) }, MANAGED);
    const { code, out } = await setup({ machine }).check();
    expect(code).toBe(1);
    oneLine(out);
    expect(out).toContain(OPENED);
  });

  it('names the signal that killed the program, not an exit code', async () => {
    const exec = (file, args) => ({ status: null, signal: 'SIGKILL', stdout: args[0] === 'session' ? '' : 'agentop v2.275.0\n', stderr: '' });
    const { out } = await setup({ user: USER, machine: fakeAgentop(HEALTHY, MANAGED), exec }).check();
    expect(out).toContain('SIGKILL');
    expect(out).not.toContain('exit null');
  });

  it('says that a list which did not answer in time did not answer', async () => {
    const machine = fakeAgentop(HEALTHY, MANAGED);
    const seen = [];
    const exec = (file, args, options) => {
      seen.push(options.timeout);
      return args[0] === 'session' ? { status: null, stdout: '', stderr: '', error: Object.assign(new Error('spawnSync agentop ETIMEDOUT'), { code: 'ETIMEDOUT' }) } : { status: 0, stdout: 'agentop v2.275.0\n', stderr: '' };
    };
    const { code, out } = await setup({ user: USER, machine, exec }).check();
    expect(code).toBe(1);
    expect(out).toContain('did not answer');
    expect(out).toContain(WAY_ON);
    expect(seen.every((timeout) => timeout > 0)).toBe(true);
  });
});
