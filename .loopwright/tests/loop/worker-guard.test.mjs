import { describe, it, expect } from 'vitest';
import { spawnSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { guard as guardCommand, HOOK_COMMAND, HOOK_MATCHER } from '../../loop/lib/worker/guard.mjs';
import { callLoop, makeRepo } from './support.mjs';

const CLI = resolve(import.meta.dirname, '../../loop/cli.mjs');
const PROJECT = resolve(import.meta.dirname, '../../..');
const bash = (command) => JSON.stringify({ tool_name: 'Bash', tool_input: { command } });
const DENIAL = { hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: expect.stringContaining('worker return') } };

const guard = (stdin) => callLoop(['worker', 'guard'], { root: makeRepo({}), stdin });

describe('loop worker guard, as a command', () => {
  it('passes with exit 0 and nothing on stdout, and never says allow', async () => {
    expect(await guard(bash('agentop session list'))).toEqual({ code: 0, out: '' });
  });

  it('refuses with exit 0 and the JSON that Claude Code reads as a denial', async () => {
    const { code, out } = await guard(bash('agentop session kill x'));
    expect(code).toBe(0);
    expect(JSON.parse(out)).toEqual(DENIAL);
  });

  it.each([['not JSON', 'agentop session kill'], ['empty', ''], ['JSON of another shape', '[1]'], ['no tool name', '{}'], ['a Bash call with no command', '{"tool_name":"Bash"}']])('refuses a payload that is %s, with exit 0', async (_name, stdin) => {
    const { code, out } = await guard(stdin);
    expect(code).toBe(0);
    expect(JSON.parse(out)).toEqual(DENIAL);
  });

  it('refuses when stdin cannot be read at all', async () => {
    const stdin = () => {
      throw new Error('EAGAIN');
    };
    const { code, out } = guardCommand([], { stdin });
    expect(code).toBe(0);
    expect(JSON.parse(out)).toEqual(DENIAL);
  });

  it('takes no argument: usage, exit 2', async () => {
    const { code, out } = await callLoop(['worker', 'guard', 'extra'], { root: makeRepo({}), stdin: bash('ls') });
    expect(code).toBe(2);
    expect(out).toContain('Usage: loop worker guard');
  });

  it('is listed in the usage of loop worker', async () => {
    expect((await callLoop(['worker'], { root: makeRepo({}) })).out).toContain('Usage: loop worker guard');
  });
});

function runCli(input, env = { PATH: dirname(process.execPath) }) {
  return spawnSync(process.execPath, [CLI, 'worker', 'guard'], { input, encoding: 'utf8', env });
}

describe('loop worker guard, as a process', () => {
  it('passes: exit 0, and stdout holds nothing but a line break', () => {
    const { status, stdout } = runCli(bash('npm test'));
    expect(status).toBe(0);
    expect(stdout).toBe('\n');
  });

  it('refuses: exit 0, and the denial on stdout', () => {
    const { status, stdout } = runCli(bash('sh -c "agentop session kill x"'));
    expect(status).toBe(0);
    expect(JSON.parse(stdout)).toEqual(DENIAL);
  });

  it('refuses what is not JSON', () => {
    expect(JSON.parse(runCli('}{').stdout)).toEqual(DENIAL);
  });

  it('refuses when nothing is on stdin at all', () => {
    expect(JSON.parse(runCli(undefined).stdout)).toEqual(DENIAL);
  });
});

// What Claude Code runs: the line of the hook, by a shell, in the project folder.
function runHook(input, PATH) {
  return spawnSync('/bin/sh', ['-c', HOOK_COMMAND], { input, encoding: 'utf8', env: { PATH, CLAUDE_PROJECT_DIR: PROJECT } });
}

describe('the line of the hook', () => {
  it('has the matcher of the design, and ends in || exit 2', () => {
    expect(HOOK_MATCHER).toBe('Bash|Agent|Task|Workflow|mcp__.*agentistics.*');
    expect(HOOK_COMMAND).toMatch(/ worker guard \|\| exit 2$/);
  });

  it('runs the guard', () => {
    const { status, stdout } = runHook(bash('agentop session kill x'), dirname(process.execPath));
    expect(status).toBe(0);
    expect(JSON.parse(stdout)).toEqual(DENIAL);
  });

  it('blocks, with exit 2, when node cannot start', () => {
    const { status, stdout } = runHook(bash('ls'), '/nonexistent');
    expect(status).toBe(2);
    expect(stdout).toBe('');
  });
});
