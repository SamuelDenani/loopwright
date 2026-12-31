/**
 * The Bash half of `loop worker guard`: is any command of the line one that a worker may not run?
 * It stops drift, not intent. It reads what is written, so a command built from a variable, a brace expansion, a
 * script file, a pipe into `sh`, `node -e`, `source` or a name in capitals gets through, and nothing here claims
 * otherwise. After a wrapper (`env`, `sudo`, `xargs`...) the command is the first word that is not an option, a
 * number or an assignment, so `sudo -u me agentop ...` is not seen: `me` is taken for the command. `git push`, `gh api`
 * and HTTP calls to the board are not looked at either.
 */
import { posix } from 'node:path';
import { refusal, shown } from './guard-reason.mjs';
import { shellCommands } from './shell-split.mjs';

const LOOP_OK = ['survey', 'commands', 'shortcuts', 'brief', 'answer', 'status', 'next', 'paths', 'ready', 'pr-body', 'audit'];
const WORKER_OK = ['return', 'check', 'status', 'guard'];
const TRACKER_OK = ['which', 'check', 'show', 'text', 'trailer'];
// A worker writes to no issue and to no pull request. `gh api` and `git push` are not looked at.
const GH_READS = new Map([['issue', ['view', 'list', 'status']], ['pr', ['view', 'list', 'diff', 'checks', 'status', 'checkout']]]);
const AGENTOP_OK = '`agentop session list`, `agentop session ls`, `agentop run -- <command>`, `agentop heavy -- <command>`, and help or version';
const WRAPPERS = ['env', 'command', 'exec', 'nohup', 'sudo', 'xargs', 'nice', 'timeout', 'npx', 'bunx', 'time'];
const SHELLS = ['sh', 'bash', 'zsh', 'fish', 'dash', 'ksh'];
const RUNTIMES = ['node', 'nodejs', 'bun', 'tsx'];
const SKIPPED = new Set(['{', '}', '!', 'if', 'then', 'elif', 'else', 'do', 'while', 'until']);
const ASSIGNMENT = /^[A-Za-z_][A-Za-z0-9_]*=/;
const OPTION_OR_NUMBER = /^-|^\d+(?:\.\d+)?[smhd]?$/;
const SHELL_FLAG = /^-[A-Za-z]*c/;
// Our two CLIs by their folders, or bare in their own folder. Another `cli.mjs` is not ours.
const OURS = /^(?:\.\/)?cli\.mjs$|(?:^|\/)(?:loop|tracker)\/cli\.mjs$/;
const isInfo = (word) => word === undefined || ['--help', '-h', '--version', '-v'].includes(word);
const nameOf = (word) => posix.basename(word);

// The words from the command itself, after assignments and keywords.
function commandStart(words) {
  const first = words.findIndex((word) => !ASSIGNMENT.test(word) && !SKIPPED.has(word));
  return first === -1 ? [] : words.slice(first);
}

// The text after `--` is a command in its turn.
function afterDashes(verb, args) {
  const dashes = args.indexOf('--');
  if (dashes === -1) return refusal(`\`agentop ${verb}\` runs a command only after \`--\`, and that is the part that gets looked at: write \`agentop ${verb} -- <command>\`.`, AGENTOP_OK);
  return commandReason(args.slice(dashes + 1));
}

function agentopReason(args) {
  const [verb, sub] = args;
  if (isInfo(verb) || (verb === 'session' && (isInfo(sub) || ['list', 'ls'].includes(sub)))) return null;
  if (verb === 'run' || verb === 'heavy') return afterDashes(verb, args);
  return refusal(`${shown(['agentop', ...args.slice(0, 2)])} is not one of the agentop commands a worker may run, and the leader does the rest.`, AGENTOP_OK);
}

function cliAllows(tracker, [command, sub]) {
  if (isInfo(command)) return true;
  if (tracker) return TRACKER_OK.includes(command);
  return command === 'worker' ? isInfo(sub) || WORKER_OK.includes(sub) : LOOP_OK.includes(command);
}

function cliReason(path, args) {
  const tracker = /(?:^|\/)tracker\/cli\.mjs$/.test(path);
  if (cliAllows(tracker, args)) return null;
  const allowed = tracker ? `\`tracker\`: ${TRACKER_OK.join(', ')}. A worker never writes to the tracker` : `\`loop\`: ${LOOP_OK.join(', ')}, and \`worker ${WORKER_OK.join('|')}\``;
  return refusal(`${shown([tracker ? 'tracker' : 'loop', ...args.slice(0, 2)])} is not one of the commands of the ${tracker ? 'tracker' : 'loop'} CLI that a worker may run, and the leader does the rest.`, allowed);
}

// `gh -R o/r pr create`: the repo comes before the family, as a flag with its value or as `--repo=o/r`.
function afterRepo(args) {
  let at = 0;
  while (args[at] === '-R' || args[at] === '--repo' || args[at]?.startsWith('--repo=')) at += args[at].includes('=') ? 1 : 2;
  return args.slice(at);
}

function ghReason(args) {
  const [family, sub] = afterRepo(args);
  const reads = GH_READS.get(family);
  if (!reads || sub === undefined || sub.startsWith('-') || reads.includes(sub)) return null;
  return refusal(`${shown(['gh', family, sub])} writes to an issue or a pull request, and a worker writes to neither: the leader does it.`, '`gh issue view|list|status` and `gh pr view|list|diff|checks|status|checkout`');
}

// `bash <<EOF` and `bash <<< text` feed it commands: the text after the operator is looked at. With no script and no text, it reads its input.
function shellReason(args, name) {
  const flag = args.findIndex((arg) => SHELL_FLAG.test(arg));
  if (flag !== -1) {
    const text = args.slice(flag + 1).find((arg) => !arg.startsWith('-'));
    return text === undefined ? null : bashReason(text);
  }
  const fed = args.findIndex((arg) => arg.startsWith('<<'));
  if (fed !== -1) {
    const text = args[fed].startsWith('<<<') && args[fed].length > 3 ? args[fed].slice(3) : args[fed + 1];
    return text === undefined ? null : bashReason(text);
  }
  const readsInput = args.every((arg) => arg.startsWith('-')) || args.includes('-s');
  return readsInput ? refusal(`${shown([name, ...args])} would run commands from its input, which cannot be checked.`, 'a shell that runs a script file or `-c <command>`') : null;
}

function wrapperReason(args) {
  const command = args.findIndex((word) => !OPTION_OR_NUMBER.test(word));
  return command === -1 ? null : commandReason(args.slice(command));
}

function runtimeReason(args) {
  const script = args.findIndex((arg) => OURS.test(arg));
  return script === -1 ? null : cliReason(args[script], args.slice(script + 1));
}

// What follows -exec, -execdir, -ok or -okdir is a command.
function findReason(args) {
  const exec = args.findIndex((arg) => /^-(exec|execdir|ok|okdir)$/.test(arg));
  return exec === -1 ? null : commandReason(args.slice(exec + 1));
}

const BY_NAME = new Map([
  ['agentop', agentopReason], ['gh', ghReason], ['find', findReason], ['eval', (args) => bashReason(args.join(' '))],
  ...RUNTIMES.map((name) => [name, runtimeReason]),
  ...SHELLS.map((name) => [name, shellReason]),
  ...WRAPPERS.map((name) => [name, wrapperReason]),
]);

function commandReason(words) {
  const [first, ...args] = commandStart(words);
  if (first === undefined) return null;
  if (OURS.test(first)) return cliReason(first, args);
  return BY_NAME.get(nameOf(first))?.(args, nameOf(first)) ?? null;
}

/** null, or why one of the commands of the line is refused. */
export function bashReason(text) {
  for (const words of shellCommands(text)) {
    const reason = commandReason(words);
    if (reason) return reason;
  }
  return null;
}
