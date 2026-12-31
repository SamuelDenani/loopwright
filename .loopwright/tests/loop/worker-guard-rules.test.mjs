import { describe, it, expect } from 'vitest';
import { guardReason } from '../../loop/lib/worker/guard-rules.mjs';
import { KILL, LOOP, PASSED_COMMANDS, REFUSED_COMMANDS } from './worker-guard-cases.mjs';

const bash = (command) => ({ tool_name: 'Bash', tool_input: { command } });
const mcp = (tool, input = {}) => ({ tool_name: `mcp__agentistics__agentistics_${tool}`, tool_input: input });

describe('guardReason, Bash', () => {
  it.each(REFUSED_COMMANDS)('refuses %s', (_name, command) => {
    expect(guardReason(bash(command))).toEqual(expect.any(String));
  });

  it.each(PASSED_COMMANDS)('passes %s', (_name, command) => {
    expect(guardReason(bash(command))).toBeNull();
  });

  it('says what it refused, what is allowed, and what to do instead', () => {
    const reason = guardReason(bash(`git status && ${KILL}`));
    expect(reason).toContain('agentop session kill');
    expect(reason).toContain('agentop session list');
    expect(reason).toContain('worker return');
    expect(reason).toContain('leader');
    expect(reason).not.toMatch(/[^ -~]/);
  });

  it.each([
    ['a read of agentop that is not on the list', 'agentop upgrade', 'is not one of the agentop commands'],
    ['agentop run without --', 'agentop run npm test', '`--`'],
    ['a loop command that does not exist', `node ${LOOP} nope`, 'is not one of the commands'],
    ['gh', 'gh pr merge 5', 'writes to an issue or a pull request'],
    ['a shell that reads its input', 'echo x | sh', 'from its input'],
  ])('says what is true of %s', (_name, command, said) => {
    expect(guardReason(bash(command))).toContain(said);
  });

  it('does not say that a command starts, ends or changes sessions when it is not about sessions', () => {
    for (const command of ['agentop upgrade', 'agentop run npm test', `node ${LOOP} nope`, 'gh pr merge 5']) expect(guardReason(bash(command))).not.toMatch(/starts, ends or changes/);
  });

  it('names the loop command that is the leader\'s', () => {
    expect(guardReason(bash(`node ${LOOP} ledger dispatch 1 d1`))).toContain('ledger');
  });

  it('every refusal ends with the way on', () => {
    for (const [, command] of REFUSED_COMMANDS) expect(guardReason(bash(command))).toMatch(/worker return[^]*leader/);
  });
});

describe('guardReason, what is not Bash', () => {
  it.each(['Agent', 'Task', 'Workflow'])('refuses %s', (tool_name) => {
    expect(guardReason({ tool_name, tool_input: {} })).toContain('worker return');
  });

  it.each(['tasks', 'task', 'task_statuses', 'task_types', 'task_next', 'task_activity', 'live_delivery', 'delivery_calendar', 'task_queue', 'session_groups', 'sessions', 'summary', 'projects', 'repos', 'costs', 'plan_limits', 'harnesses', 'harness_models'])('passes the reading tool %s', (tool) => {
    expect(guardReason(mcp(tool))).toBeNull();
  });

  it.each(['block', 'question', 'notice'])('passes a session message of kind %s', (kind) => {
    expect(guardReason(mcp('session_message', { to: 'x', kind, body: 'hi' }))).toBeNull();
  });

  it.each([['handback'], ['HANDBACK'], [undefined], [5], ['other']])('refuses a session message of kind %s', (kind) => {
    expect(guardReason(mcp('session_message', { to: 'x', kind, body: 'hi', awaiting: 'y' }))).toContain('worker return');
  });

  it('refuses a session message with no input', () => {
    expect(guardReason({ tool_name: 'mcp__agentistics__agentistics_session_message' })).toEqual(expect.any(String));
  });

  it.each(['task_create', 'task_status', 'task_comment', 'task_claim', 'task_edit', 'task_queue_answer', 'session_leads', 'session_role', 'session_kill', 'session_hold_x', 'brand_new_tool_of_tomorrow', ''])('refuses the tool %s, which is not on the list', (tool) => {
    expect(guardReason(mcp(tool))).toContain('worker return');
  });

  it.each([
    ['mcp__plugin_agentistics_board__agentistics_tasks', null],
    ['mcp__plugin_agentistics_board__agentistics_task_create', 'string'],
    ['mcp__other__agentistics_task_create', 'string'],
    ['mcp__agentistics', 'string'],
    ['mcp__github__create_issue', null],
    ['Read', null],
    ['Edit', null],
  ])('%s', (tool_name, expected) => {
    expect(guardReason({ tool_name, tool_input: {} })).toEqual(expected === null ? null : expect.any(String));
  });
});

describe('guardReason, a payload it cannot read', () => {
  it.each([
    [undefined], [null], ['text'], [5], [[]], [{}], [{ tool_name: 5 }], [{ tool_name: '' }],
    [{ tool_name: 'Bash' }], [{ tool_name: 'Bash', tool_input: null }], [{ tool_name: 'Bash', tool_input: 'ls' }],
    [{ tool_name: 'Bash', tool_input: {} }], [{ tool_name: 'Bash', tool_input: { command: '' } }], [{ tool_name: 'Bash', tool_input: { command: ['ls'] } }],
    [{ tool_name: 'Bash', tool_input: { command: '"$(echo '.repeat(20000) } }],
  ])('refuses the payload %# and does not throw', (payload) => {
    const reason = guardReason(payload);
    expect(reason).toEqual(expect.any(String));
    expect(reason).toContain('worker return');
  });
});
