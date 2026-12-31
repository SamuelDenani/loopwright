/**
 * The Bash half of `loop worker guard`: is any command of the line one that a worker may not run?
 * It stops drift, not intent. It reads what is written, so a command built from a variable, a brace expansion, a
 * script file, a pipe into `sh` or `node -e` gets through, and nothing here claims otherwise.
 */
import { posix } from 'node:path';
import { refusal, shown } from './guard-reason.mjs';
import { shellCommands } from './shell-split.mjs';

const LOOP_OK = ['survey', 'commands', 'shortcuts', 'brief', 'answer', 'status', 'next', 'paths', 'ready', 'pr-body', 'audit'];
const WORKER_OK = ['return', 'check', 'status', 'guard'];
const TRACKER_OK = ['which', 'check', 'show', 'text', 'trailer'];
const WRAPPERS = new Set(['env', 'command', 'exec', 'nohup', 'sudo', 'doas', 'xargs', 'nice', 'ionice', 'timeout', 'npx', 'bunx', 'setsid', 'stdbuf', 'watch', 'builtin', 'caffeinate', 'parallel', 'unbuffer', 'strace', 'time', 'coproc', 'busybox', 'toybox']);
const SHELLS = new Set(['sh', 'bash', 'zsh', 'fish', 'dash', 'ksh', 'su', 'script']);
const RUNTIMES = new Set(['node', 'nodejs', 'bun', 'tsx']);
const SKIPPED = new Set(['{', '}', '!', 'if', 'then', 'elif', 'else', 'do', 'while', 'until']);
const ASSIGNMENT = /^[A-Za-z_][A-Za-z0-9_]*=/;
const REDIRECT = /^\d*(?:[<>]|&>)/;
// A redirection that is only its operator takes the next word as its target. The splitter has already taken the delimiter of `<<`.
const OPERATOR_ONLY = /^\d*(?:>>?|<<<|<|>&|<&|<>|>\||&>>?)$/;
const SHELL_FLAG = /^-[A-Za-z]*c/;

// Lower case, because a disk that ignores case finds `AGENTOP` too.
const nameOf = (word) => posix.basename(word).toLowerCase();
const isCli = (word) => nameOf(word) === 'cli.mjs';
const isTarget = (word) => ['agentop', 'eval'].includes(nameOf(word)) || SHELLS.has(nameOf(word)) || RUNTIMES.has(nameOf(word)) || isCli(word);

// The words from the command itself, after assignments, keywords and redirections.
function commandStart(words) {
  let i = 0;
  while (i < words.length) {
    const word = words[i];
    if (word === 'function') i += 2;
    else if (ASSIGNMENT.test(word) || SKIPPED.has(word)) i += 1;
    else if (REDIRECT.test(word)) i += OPERATOR_ONLY.test(word) ? 2 : 1;
    else break;
  }
  return words.slice(i);
}

// `bash <<< "cmd"` and `sh <<EOF` feed it commands: their operands are not scripts.
function withoutRedirections(args) {
  const kept = [];
  for (let i = 0; i < args.length; i += 1) {
    if (!REDIRECT.test(args[i])) kept.push(args[i]);
    else if (OPERATOR_ONLY.test(args[i])) i += 1;
  }
  return kept;
}

function agentopReason(args) {
  const [verb, sub] = args;
  if (verb === 'session' && ['list', 'ls'].includes(sub)) return null;
  const allowed = '`agentop session list`, `agentop session ls` and `agentop run -- <command>`';
  if (verb !== 'run') return refusal(`${shown(['agentop', ...args.slice(0, 2)])} starts, ends or changes sessions or the board, and that is the leader's.`, allowed);
  const dashes = args.indexOf('--');
  if (dashes === -1) return refusal('`agentop run` needs `--` before the command, so that the command can be checked.', allowed);
  return commandReason(args.slice(dashes + 1));
}

function cliReason(path, args) {
  const tracker = /(^|\/)tracker\/cli\.mjs$/i.test(path);
  const [command, sub] = args;
  const ok = tracker ? TRACKER_OK.includes(command) : command === 'worker' ? WORKER_OK.includes(sub) : LOOP_OK.includes(command);
  if (ok) return null;
  const mine = tracker ? `\`tracker/cli.mjs\` only reads (${TRACKER_OK.join(', ')})` : `\`loop\` only reads (${LOOP_OK.join(', ')}) and \`worker ${WORKER_OK.join('|')}\``;
  return refusal(`${shown([tracker ? 'tracker' : 'loop', ...args.slice(0, 2)])} writes to the ledger, the board or the sessions, and that is the leader's.`, mine);
}

function shellReason(name, all) {
  const args = withoutRedirections(all);
  const flag = args.findIndex((arg) => SHELL_FLAG.test(arg) && !arg.startsWith('--'));
  if (flag === -1) {
    const readsInput = args.every((arg) => arg.startsWith('-')) || args.includes('-s');
    return readsInput ? refusal(`${shown([name, ...args])} would run commands from its input, which cannot be checked.`, 'a shell that runs a script file or `-c <command>`') : null;
  }
  const text = args.slice(flag + 1).find((arg) => !arg.startsWith('-'));
  return text === undefined ? null : bashReason(text);
}

function wrapperReason(name, args) {
  if (name === 'command' && /^-[vV]$/.test(args[0] ?? '')) return null; // only asks where a program is
  // `env -S 'cmd args'` and `find -exec cmd args \;` carry a command that this scan would not see as one.
  const split = args.findIndex((arg) => /^(-S|--split-string)/.test(arg));
  if (name === 'env' && split !== -1) return bashReason([args[split].replace(/^(-S|--split-string=?)/, ''), ...args.slice(split + 1)].join(' '));
  const target = args.findIndex(isTarget);
  return target === -1 ? null : commandReason(args.slice(target));
}

function commandReason(words) {
  const [first, ...args] = commandStart(words);
  if (first === undefined) return null;
  const name = nameOf(first);
  if (name === 'agentop') return agentopReason(args);
  if (isCli(first)) return cliReason(first, args);
  if (RUNTIMES.has(name)) return runtimeReason(args);
  if (name === 'eval') return bashReason(args.join(' '));
  if (SHELLS.has(name)) return shellReason(name, args);
  if (name === 'find') return findReason(args);
  return WRAPPERS.has(name) ? wrapperReason(name, args) : null;
}

function runtimeReason(args) {
  const script = args.findIndex(isCli);
  return script === -1 ? null : cliReason(args[script], args.slice(script + 1));
}

// What follows -exec, -execdir, -ok or -okdir is a command.
function findReason(args) {
  const exec = args.findIndex((arg) => /^-(exec|execdir|ok|okdir)$/.test(arg));
  return exec === -1 ? null : commandReason(args.slice(exec + 1));
}

/** null, or why one of the commands of the line is refused. */
export function bashReason(text) {
  for (const words of shellCommands(text)) {
    const reason = commandReason(words);
    if (reason) return reason;
  }
  return null;
}
