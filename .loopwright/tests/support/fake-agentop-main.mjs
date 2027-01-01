// The program behind the fake `agentop`, written from the behaviour of Agentistics 2.275.0 and nothing else of it.
// State is a JSON file, so that it holds across processes. A flag it does not know exits 2, so that a wrong flag fails a test.
import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const VALUE_FLAGS = ['--role', '--cwd', '--name', '--model', '--task', '--subtask', '-p'];
// Refusals before the start: exit 1 and the JSON, no row. `stderr-only` is the caller that Agentistics does not know.
const REFUSALS = {
  memory_budget: () => ({ code: 'memory_budget', refusal: 'memory', message: 'This machine cannot hold another assistant session now.' }),
  'top-tier-cap': (options) => ({ started: false, code: 'top-tier-cap', harness: 'claude', model: options['--model'] ?? null, running: 2, cap: 2, adding: 1, message: 'Two sessions on the top model are running, which is the cap.' }),
  cwd_shared_checkout: () => ({ started: false, code: 'cwd_shared_checkout', detail: 'This folder is the shared checkout, and a worker needs a worktree of its own.' }),
};

const json = (value) => `${JSON.stringify(value, null, 2)}\n`;

function claudeOptions(args) {
  const options = {};
  for (let i = 0; i < args.length; i += 1) {
    if (['--bg', '--json'].includes(args[i])) options[args[i]] = true;
    else if (VALUE_FLAGS.includes(args[i]) && i + 1 < args.length) options[args[i]] = args[(i += 1)];
    else return undefined;
  }
  return options;
}

function refusalOf(mode, options) {
  if (mode === 'stderr-only') return { status: 1, stderr: 'Cannot start: the caller is not a verified session.\n' };
  return REFUSALS[mode] && { status: 1, stdout: json(REFUSALS[mode](options)) };
}

const newRow = (id, options, cwd) => ({ id, harness: 'claude', label: options['--name'] ?? null, cwd: options['--cwd'] ?? cwd, role: options['--role'], model: options['--model'], task: options['--task'], subtask: options['--subtask'], status: 'running' });

// The fields of `session claude --json` in Agentistics 2.275.0: the id, the label and the filing block.
const printedOf = (row, ready) => ({ id: row.id, harness: row.harness, label: row.label, taskId: row.task ?? null, subtaskId: row.subtask ?? null, folder: null, cwd: row.cwd, role: row.role ?? null, warnings: [], configuration: { ready } });

function startSession(state, args, cwd) {
  const options = claudeOptions(args);
  if (!options) return { status: 2, stderr: 'fake agentop: unknown argument for `session claude`\n' };
  const mode = state.config.claude ?? 'ok';
  const refused = refusalOf(mode, options);
  if (refused) return refused;
  const row = newRow(`fake-${state.rows.length + 1}`, options, cwd);
  state.rows.push(row);
  const ready = mode !== 'not-ready';
  return { status: ready ? 0 : 1, stdout: json(printedOf(row, ready)), hang: mode === 'hang' ? state.config.hangMs ?? 5000 : 0 };
}

function listSessions(state) {
  const { states = {}, unavailable = null, listExit = 0 } = state.config;
  const sessions = state.rows.map((row) => ({ ...row, activity: 'working', ...states[row.id] }));
  return { status: listExit, stdout: json({ sessions, attention: null, unavailable }) };
}

function endSession(state, id, args) {
  const row = state.rows.find((candidate) => candidate.id === id);
  if (!row || state.config.killExit) return { status: 1, stderr: `Cannot confirm that ${id} ended.\n` };
  row.status = 'closed';
  return { status: 0, stdout: args.includes('--json') ? json({ id, retired: true }) : `Killed ${id}.\n` };
}

// Agentistics 2.275.0 only files a request: exit 0 and a JSON, and the session ends later. One that has ended is refused, with nothing on stdout.
function retireSession(state, id) {
  const row = state.rows.find((candidate) => candidate.id === id);
  if (!row || state.config.killExit) return { status: 1, stderr: `Cannot confirm that ${id} was asked to retire.\n` };
  const now = { ...row, ...state.config.states?.[id] };
  if (['exited', 'closed'].includes(now.status) || now.activity === 'exited') return { status: 1, stderr: `Session ${id} has already ended.\n` };
  return { status: 0, stdout: json({ id, retire: { requested: true }, serverRunning: true }) };
}

function sessionVerb(state, [sub, ...rest], cwd) {
  if (sub === 'claude') return startSession(state, rest, cwd);
  if (sub === 'list' && rest.join(' ') === '--json') return listSessions(state);
  if (sub === 'kill' && rest.length === 1) return endSession(state, rest[0], rest);
  if (sub === 'retire' && rest.length === 2 && rest[1] === '--json') return retireSession(state, rest[0]);
  return undefined;
}

function answer(state, argv, cwd) {
  const canned = state.config.answers?.[argv.join(' ')];
  if (canned) return canned;
  if (argv.join(' ') === '--version') return { status: 0, stdout: 'agentop v2.275.0\n' };
  const found = argv[0] === 'session' && sessionVerb(state, argv.slice(1), cwd);
  return found || { status: 2, stderr: `fake agentop: unknown arguments: ${argv.join(' ')}\n` };
}

/** Runs one call of the fake, and returns what the program is to do: print, exit, and maybe hang for a while. */
export function run(dir, argv, { cwd, env }) {
  const file = join(dir, 'state.json');
  const state = JSON.parse(readFileSync(file, 'utf8'));
  state.calls.push({ args: argv, cwd, managed: env.AGENTOP_MANAGED_ID, offline: env.AGENTISTICS_NO_UPDATE_CHECK });
  const result = answer(state, argv, cwd);
  // Beside it and renamed onto it, so that a test that reads the state while a call writes it never sees half of it.
  writeFileSync(`${file}.${process.pid}.tmp`, JSON.stringify(state));
  renameSync(`${file}.${process.pid}.tmp`, file);
  return result;
}
