// A fake `agentop` on a PATH of its own, so that no test can reach a real one. Left to itself it behaves as Agentistics
// 2.275.0 does for the commands of worker mode (see fake-agentop-main.mjs). `answers` is a table keyed by the arguments
// ("session list --json") whose entries win over that, for the odd answers of `worker check`: { stdout, status, stderr }.
// The PATH holds one folder: the fake, and links to node and git, which the commands under test need. Nothing else.
import { accessSync, chmodSync, constants, mkdirSync, mkdtempSync, readFileSync, realpathSync, renameSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';

const MAIN = new URL('./fake-agentop-main.mjs', import.meta.url).href;

export const PIPE_TAKES = 65_536;

// The program is a node script, started by the absolute path of the running node, so it needs no PATH to start.
const script = (dir) => `#!${process.execPath}
import(${JSON.stringify(MAIN)}).then(({ run }) => {
  const { status, stdout = '', stderr = '', hang = 0 } = run(${JSON.stringify(dir)}, process.argv.slice(2), { cwd: process.cwd(), env: process.env });
  // The real one ends before a pipe took all of a long print, and still exits 0. Only a file gets the whole text.
  process.stdout.write(process.getBuiltinModule('node:fs').fstatSync(1).isFile() ? stdout : stdout.slice(0, ${PIPE_TAKES}));
  process.stderr.write(stderr);
  // A hang keeps the process alive after the row is added, as an agentop that does not answer does.
  setTimeout(() => process.exit(status), hang);
});
`;

const onPath = (program) => (process.env.PATH ?? '').split(delimiter).map((folder) => join(folder, program)).find((file) => {
  try {
    accessSync(file, constants.X_OK);
    return true;
  } catch {
    return false;
  }
});

export const answer = (stdout = '', status = 0, stderr = '') => ({ stdout, status, stderr });
export const sessionList = (extra = {}) => answer(JSON.stringify({ sessions: [], attention: null, unavailable: null, ...extra }));
export const HEALTHY = { '--version': answer('agentop v2.275.0\n'), 'session list --json': sessionList() };

const tempDir = () => realpathSync(mkdtempSync(join(tmpdir(), 'lw-fake-agentop-')));

/** `env` is the whole environment for a command: only the fake is on its PATH. `dir` is its folder, for a test that wants it. */
export function fakeAgentop(answers = {}, extraEnv = {}, dir = tempDir()) {
  const bin = join(dir, 'bin');
  mkdirSync(bin, { recursive: true });
  writeFileSync(join(bin, 'agentop'), script(dir));
  chmodSync(join(bin, 'agentop'), 0o755);
  symlinkSync(process.execPath, join(bin, 'node'));
  symlinkSync(onPath('git'), join(bin, 'git'));
  const file = join(dir, 'state.json');
  writeFileSync(file, JSON.stringify({ calls: [], rows: [], config: { answers } }));
  const read = () => JSON.parse(readFileSync(file, 'utf8'));
  return {
    env: { PATH: bin, ...extraEnv },
    calls: () => read().calls,
    rows: () => read().rows,
    // What the fake does next: answers, claude (ok, not-ready, memory_budget, top-tier-cap, cwd_shared_checkout, stderr-only, hang), hangMs, states, unavailable, listExit, killExit.
    set(patch) {
      const state = read();
      writeFileSync(`${file}.set`, JSON.stringify({ ...state, config: { ...state.config, ...patch } }));
      renameSync(`${file}.set`, file);
    },
  };
}

/** A machine with no agentop at all: a PATH that holds an empty folder. */
export function noAgentop(extraEnv = {}) {
  const bin = join(tempDir(), 'bin');
  mkdirSync(bin);
  return { env: { PATH: bin, ...extraEnv }, calls: () => [] };
}
