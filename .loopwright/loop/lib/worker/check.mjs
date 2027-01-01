/** `loop worker check`: who opens the specialists, and whether this machine can do it. */
import { parseArgs } from 'node:util';
import { RANGE, versionProblem } from '../../../tracker/lib/agentistics-version.mjs';
import { safe } from '../../../tracker/lib/safe.mjs';
import { readSettings, resolveWorkers, sourceLabel } from '../../../tracker/lib/settings.mjs';
import { refused } from '../refusal.mjs';
import { CHECK_USAGE } from './usage.mjs';


const WAY_ON = 'To open the specialists as subagents instead, run with `--workers subagent`.';
const WHY_TRIED = 'Workers were tried because Agentistics opened this session; to turn that off for good, set workers.provider: subagent in ~/.loopwright/config.yml.';
const TIMEOUT_MS = 20_000;
// The offline flag of `agentop --version`: with it the version check asks no network.
const OFFLINE = { AGENTISTICS_NO_UPDATE_CHECK: '1' };

export const firstLine = (text) => (text ?? '').trim().split('\n')[0];
// What agentop printed is data from outside: one line, cut short.
export const shown = (text) => safe(text, 120);
export const why = (result) => shown(result.error?.message || firstLine(result.stderr) || (result.signal ? `killed by ${result.signal}` : `exit ${result.status}`));
export const failed = (result) => result.error || result.status !== 0;
export const parseJson = (text) => {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
};

function parseFlag(argv) {
  try {
    return { flag: parseArgs({ args: argv, options: { workers: { type: 'string' } }, strict: true, allowPositionals: false }).values.workers };
  } catch (error) {
    return { usage: `loop worker check: ${error.message}\n${CHECK_USAGE}` };
  }
}

// What agentop answered to `--version`, or the sentence that says why it cannot be used. The caller adds the way on.
function version({ exec, env }) {
  const result = exec('agentop', ['--version'], { env: { ...env, ...OFFLINE }, timeout: TIMEOUT_MS });
  if (result.error?.code === 'ENOENT') return { problem: 'agentop is not on the PATH, so Agentistics is not installed here, or its command is not found.' };
  if (failed(result)) return { problem: `\`agentop --version\` did not answer (${why(result)}).` };
  const line = firstLine(result.stdout);
  const number = /^agentop v(\S+)$/.exec(line)?.[1];
  if (number === undefined) return { problem: `Cannot read the Agentistics version from the first line of \`agentop --version\` ("${shown(line)}"). This needs Agentistics ${RANGE}.` };
  const problem = versionProblem(number);
  return problem ? { problem } : { number };
}

/** What `agentop session list --json` answered. The list grows with every session kept, so it goes through a file: agentop cuts it on a pipe. */
export const askSessions = ({ exec, env, root }, timeout = TIMEOUT_MS) => exec('agentop', ['session', 'list', '--json'], { env, cwd: root, timeout, stdoutToFile: true });

function sessionsProblem(ctx) {
  const result = askSessions(ctx);
  if (failed(result)) return `Agentistics did not answer \`agentop session list --json\` (${why(result)}).`;
  const list = parseJson(result.stdout);
  if (!Array.isArray(list?.sessions)) return 'Agentistics answered `agentop session list --json` with something that is not a JSON list of "sessions".';
  return list.unavailable ? `Agentistics did not answer: it says "${shown(list.unavailable)}".` : undefined;
}

// The four ways it is not possible, in the order that the later ones depend on the earlier ones.
function problemOf(ctx) {
  const found = version(ctx);
  if (found.problem) return { problem: found.problem };
  if (!ctx.env.AGENTOP_MANAGED_ID) return { problem: 'This session was not opened by Agentistics (AGENTOP_MANAGED_ID is not set). Open this session from Agentistics.' };
  return { problem: sessionsProblem(ctx), number: found.number };
}

export function check(argv, ctx) {
  const { flag, usage } = parseFlag(argv);
  if (usage) return { code: 2, out: usage };
  const { provider, source } = resolveWorkers({ ...readSettings(ctx), flag, managed: ctx.env.AGENTOP_MANAGED_ID });
  const line = `workers: ${provider} (${sourceLabel(source, 'workers')})`;
  if (provider === 'subagent') return { code: 0, out: line };
  const { problem, number } = problemOf(ctx);
  return problem ? refused([{ rule: 'worker-check', what: [problem, WAY_ON, source === 'session' && WHY_TRIED].filter(Boolean).join(' ') }]) : { code: 0, out: `${line}, Agentistics ${number}` };
}
