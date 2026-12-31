/**
 * `loop worker guard`: the PreToolUse hook of a worker. It reads the hook's JSON on stdin and answers as Claude Code
 * wants: a pass is exit 0 and nothing on stdout (never `allow`, which would skip the prompt of the person), a refusal is
 * exit 0 and a `deny` JSON (exit 1 would not block). The rules are in guard-rules.mjs.
 */
import { guardReason } from './guard-rules.mjs';
import { refusal } from './guard-reason.mjs';
import { GUARD_USAGE } from './usage.mjs';

export const HOOK_MATCHER = 'Bash|Agent|Task|Workflow|mcp__.*agentistics.*';
// `|| exit 2`: exit 2 also blocks, so a node that does not start does not let everything through. Claude Code shows the
// stderr of an exit 2 to the model and the person, and ignores its stdout, so the reason is said there.
const COULD_NOT_RUN = 'loopwright: the worker guard could not run, so every call of this worker is blocked. Check that node is installed, and run: npm ci --prefix .loopwright';
export const HOOK_COMMAND = `node "$CLAUDE_PROJECT_DIR/.loopwright/loop/cli.mjs" worker guard || { echo '${COULD_NOT_RUN}' >&2; exit 2; }`;

const deny = (reason) => ({
  code: 0,
  out: JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: reason } }),
});

function payloadOf(stdin) {
  try {
    return { payload: JSON.parse(stdin()) };
  } catch (error) {
    return { reason: refusal(`This call cannot be read (${error.name}), and a call that cannot be read is refused.`) };
  }
}

export function guard(argv, ctx) {
  if (argv.length) return { code: 2, out: GUARD_USAGE };
  const read = payloadOf(ctx.stdin);
  const reason = read.reason ?? guardReason(read.payload);
  return reason ? deny(reason) : { code: 0, out: '' };
}
