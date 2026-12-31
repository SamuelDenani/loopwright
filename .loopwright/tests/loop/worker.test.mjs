import { describe, it, expect } from 'vitest';
import { answer, fakeAgentop, noAgentop, sessionList, HEALTHY } from '../support/fake-agentop.mjs';
import { callLoop, makeRepo, writeFiles } from './support.mjs';

const USER = 'workers:\n  provider: agentistics\n';
const MANAGED = { AGENTOP_MANAGED_ID: 'session-1' };
const WAY_ON = '--workers subagent';

// A repo and a home of their own, a machine from `fakeAgentop` or `noAgentop`, and the files that are asked for.
function setup({ user, project, machine = fakeAgentop(HEALTHY, MANAGED), exec } = {}) {
  const root = makeRepo({});
  writeFiles(root, { ...(user && { '.home/.loopwright/config.yml': user }), ...(project && { '.loopwright/config.json': project }) });
  const check = (...argv) => callLoop(['worker', 'check', ...argv], { root, env: machine.env, exec });
  return { check, calls: machine.calls };
}

describe('loop worker check, with nothing to open', () => {
  it('answers subagent with nothing set, and runs nothing about Agentistics (A1)', async () => {
    const { check, calls } = setup();
    expect(await check()).toEqual({ code: 0, out: 'workers: subagent (base default)' });
    expect(calls()).toEqual([]);
  });

  it.each([
    ['set to subagent in the user file', { user: 'workers:\n  provider: subagent\n' }, [], 'user setting'],
    ['agentistics, overridden by the flag', { user: USER }, ['--workers', 'subagent'], '--workers flag'],
    ['the board setting only', { user: 'tracker:\n  provider: agentask\n' }, [], 'base default'],
  ])('%s: subagent, and no call', async (_name, options, argv, why) => {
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

  it.each([[[]], [['status']], [['check', 'extra']], [['check', '--nope']], [['check', '--workers']]])('%j is a usage error, exit 2', async (argv) => {
    const { code, out } = await callLoop(['worker', ...argv], { root: makeRepo({}) });
    expect(code).toBe(2);
    expect(out).toContain('Usage: loop worker check [--workers subagent|agentistics]');
  });
});

describe('loop worker check, when Agentistics can be used', () => {
  it('says so, with the version, asking each of its two questions once, the version offline', async () => {
    const { check, calls } = setup({ user: USER });
    expect(await check()).toEqual({ code: 0, out: 'workers: agentistics (user setting), Agentistics 2.275.0' });
    expect(calls()).toEqual([
      { args: ['--version'], offline: '1', managed: 'session-1' },
      { args: ['session', 'list', '--json'], managed: 'session-1' },
    ]);
  });

  it('is on for the flag alone too', async () => {
    expect((await setup().check('--workers=agentistics')).out).toBe('workers: agentistics (--workers flag), Agentistics 2.275.0');
  });
});

const CASES = [
  ['agentop is not on the PATH', { machine: noAgentop(MANAGED) }, 'not on the PATH'],
  ['its version is below the range', { answers: { ...HEALTHY, '--version': answer('agentop v2.272.0\n') } }, '2.272.0'],
  ['its version is not below 3.0.0', { answers: { ...HEALTHY, '--version': answer('agentop v3.0.0\n') } }, '3.0.0'],
  ['its version cannot be read', { answers: { ...HEALTHY, '--version': answer('hello\n') } }, 'Could not read'],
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

describe('loop worker check, when it is not possible (A3)', () => {
  it.each(CASES)('%s: exit 1, says which, and names the way on', async (_name, options, which) => {
    const { check } = setup({ user: USER, machine: machineOf(options) });
    const { code, out } = await check();
    expect(code).toBe(1);
    expect(out).toMatch(/^REFUSED worker-check: /);
    expect(out).toContain(which);
    expect(out).toContain(WAY_ON);
    expect(out.split('\n')).toHaveLength(1);
  });

  it('stops at the first one: a bad version is said before the missing session', async () => {
    const machine = fakeAgentop({ ...HEALTHY, '--version': answer('agentop v1.0.0\n') });
    const { out } = await setup({ user: USER, machine }).check();
    expect(out).toContain('1.0.0');
    expect(out).not.toContain('AGENTOP_MANAGED_ID');
    expect(machine.calls().map((call) => call.args.join(' '))).toEqual(['--version']);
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
