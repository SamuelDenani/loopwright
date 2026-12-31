import { describe, it, expect } from 'vitest';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { guard as guardCommand, HOOK_COMMAND, HOOK_MATCHER } from '../../loop/lib/worker/guard.mjs';
import { WORKERS } from '../../tracker/lib/settings.mjs';
import { CHECK_USAGE } from '../../loop/lib/worker/usage.mjs';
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
    expect(HOOK_COMMAND).toMatch(/ worker guard \|\| \{ .*>&2; exit 2; \}$/);
  });

  it('runs the guard', () => {
    const { status, stdout } = runHook(bash('agentop session kill x'), dirname(process.execPath));
    expect(status).toBe(0);
    expect(JSON.parse(stdout)).toEqual(DENIAL);
  });

  it('blocks, with exit 2, when node cannot start, and says why on stderr, which is what Claude Code reads', () => {
    const { status, stdout, stderr } = runHook(bash('ls'), '/nonexistent');
    expect(status).toBe(2);
    expect(stdout).toBe('');
    expect(stderr).toContain('npm ci --prefix .loopwright');
    expect(stderr).toContain('blocked');
  });

  it('does not say it when the guard did run, even for a denial', () => {
    expect(runHook(bash('agentop session kill x'), dirname(process.execPath)).stderr).toBe('');
  });
});

// A copy of the code of the loop with no node_modules anywhere above it: a clone that never ran `npm ci --prefix .loopwright`.
function bareCopy() {
  const root = mkdtempSync(join(tmpdir(), 'lw-bare-'));
  for (const folder of ['loop', 'tracker', 'scripts']) cpSync(resolve(import.meta.dirname, '../..', folder), join(root, '.loopwright', folder), { recursive: true, filter: (file) => !file.includes('node_modules') });
  return root;
}

describe('loop worker guard, with the packages not installed', () => {
  const run = (root, input) => spawnSync(process.execPath, [join(root, '.loopwright/loop/cli.mjs'), 'worker', 'guard'], { input, encoding: 'utf8', env: { PATH: dirname(process.execPath) } });

  it('still answers: a pass, and a denial', () => {
    const root = bareCopy();
    expect(run(root, bash('npm test'))).toMatchObject({ status: 0, stdout: '\n' });
    const refused = run(root, bash('agentop session kill x'));
    expect(refused.status).toBe(0);
    expect(JSON.parse(refused.stdout)).toEqual(DENIAL);
  });

  it('keeps `worker check` for what needs a package, and says to install it', () => {
    const { status, stdout } = spawnSync(process.execPath, [join(bareCopy(), '.loopwright/loop/cli.mjs'), 'worker', 'check'], { encoding: 'utf8', env: { PATH: dirname(process.execPath) } });
    expect(status).toBe(2);
    expect(stdout).toContain('npm ci --prefix .loopwright');
  });

  it('keeps the usage of check in step with the openers that the setting accepts', () => {
    expect(CHECK_USAGE).toBe(`Usage: loop worker check [--workers ${WORKERS.join('|')}]`);
  });

  it('lists its usage with no package too', () => {
    const { status, stdout } = spawnSync(process.execPath, [join(bareCopy(), '.loopwright/loop/cli.mjs'), 'worker'], { encoding: 'utf8', env: { PATH: dirname(process.execPath) } });
    expect(status).toBe(2);
    expect(stdout).toContain('Usage: loop worker check [--workers subagent|agentistics]');
  });
});
