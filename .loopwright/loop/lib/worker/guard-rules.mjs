/**
 * The rules of `loop worker guard`, as one pure function: `guardReason(payload)` is null when the call may go
 * on, and the reason when a worker may not make it. The payload is what Claude Code gives a PreToolUse hook.
 * It never throws: what it cannot read, it refuses. It stops drift, not intent (see guard-bash.mjs).
 */
import { bashReason } from './guard-bash.mjs';
import { refusal, shown } from './guard-reason.mjs';

const SPAWNERS = new Set(['agent', 'task', 'workflow']);
// The tools of Agentistics that only read, each checked against its risk class `R` in agentToolPolicy.ts (2.269.0 and 2.275.0).
// `agentistics_session_leads` is not here: it POSTs even when it only reads. A tool that does not exist yet is not here either.
const READING = new Set(['tasks', 'task', 'task_statuses', 'task_types', 'task_next', 'task_activity', 'live_delivery', 'delivery_calendar', 'task_queue', 'session_groups', 'sessions', 'summary', 'projects', 'repos', 'costs', 'plan_limits', 'harnesses', 'harness_models'].map((name) => `agentistics_${name}`));
// A handback moves the piece to review: the leader does that, from the answer file.
const MESSAGE_KINDS = ['block', 'question', 'notice'];

const unreadable = (why) => refusal(`This call cannot be read (${why}), and a call that cannot be read is refused.`);

const bashTool = (input) => {
  const command = input?.command;
  return typeof command === 'string' && command.trim() ? bashReason(command) : unreadable('a Bash call with no command text');
};

function mcpTool(tool, input) {
  const name = tool.slice(tool.lastIndexOf('__') + 2);
  const allowed = 'the reading tools of Agentistics, and `agentistics_session_message` with kind block, question or notice';
  if (name === 'agentistics_session_message') {
    return MESSAGE_KINDS.includes(input?.kind) ? null : refusal(`${shown([name, 'kind', String(input?.kind)])} is not allowed: a handback moves the piece to review, and that is the leader's.`, allowed);
  }
  return READING.has(name) ? null : refusal(`${shown([name])} writes to the board or changes a session, or is not known here.`, allowed);
}

function decide(payload) {
  const tool = payload?.tool_name;
  if (typeof tool !== 'string' || !tool) return unreadable('no tool name');
  if (SPAWNERS.has(tool.toLowerCase())) return refusal(`${shown([tool])} would start another agent, and a worker starts none.`);
  if (tool === 'Bash') return bashTool(payload.tool_input);
  return /agentistics/i.test(tool) && tool.startsWith('mcp__') ? mcpTool(tool, payload.tool_input) : null;
}

export function guardReason(payload) {
  try {
    return decide(payload);
  } catch (error) {
    return unreadable(`${error.name}: it is too deeply nested or too odd to read`);
  }
}
