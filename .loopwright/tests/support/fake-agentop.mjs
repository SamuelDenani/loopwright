// A fake `agentop` on a PATH of its own, so that no test can reach a real one. It answers from a table keyed by
// the arguments ("session list --json") and records every call, with the two variables that matter to it.
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const answer = (stdout = '', status = 0, stderr = '') => ({ stdout, status, stderr });

// The shape read from Agentistics 2.275.0: `session list --json` answers { sessions, attention, unavailable }.
export const sessionList = (extra = {}) => answer(JSON.stringify({ sessions: [], attention: null, unavailable: null, ...extra }));
export const HEALTHY = { '--version': answer('agentop v2.275.0\n'), 'session list --json': sessionList() };

// The program is a Node script, started by the absolute path of the running Node, so its PATH holds nothing else.
const script = (dir) => `#!${process.execPath}
const fs = require('node:fs');
const dir = ${JSON.stringify(dir)};
const args = process.argv.slice(2);
const seen = { args, offline: process.env.AGENTISTICS_NO_UPDATE_CHECK, managed: process.env.AGENTOP_MANAGED_ID };
fs.appendFileSync(dir + '/calls.jsonl', JSON.stringify(seen) + '\\n');
const reply = JSON.parse(fs.readFileSync(dir + '/answers.json', 'utf8'))[args.join(' ')];
if (!reply) { process.stderr.write('fake agentop: no answer for ' + args.join(' ') + '\\n'); process.exit(99); }
process.stdout.write(reply.stdout);
process.stderr.write(reply.stderr);
process.exit(reply.status);
`;

const tempDir = () => realpathSync(mkdtempSync(join(tmpdir(), 'lw-fake-agentop-')));

// `env` is the whole environment to hand to a command: only the fake is on its PATH.
export function fakeAgentop(answers = HEALTHY, extraEnv = {}) {
  const dir = tempDir();
  const bin = join(dir, 'bin');
  mkdirSync(bin);
  writeFileSync(join(bin, 'agentop'), script(dir));
  chmodSync(join(bin, 'agentop'), 0o755);
  writeFileSync(join(dir, 'answers.json'), JSON.stringify(answers));
  writeFileSync(join(dir, 'calls.jsonl'), '');
  const calls = () => readFileSync(join(dir, 'calls.jsonl'), 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line));
  return { env: { PATH: bin, ...extraEnv }, calls };
}

// A machine with no agentop at all: a PATH that holds an empty folder.
export function noAgentop(extraEnv = {}) {
  const bin = join(tempDir(), 'bin');
  mkdirSync(bin);
  return { env: { PATH: bin, ...extraEnv }, calls: () => [] };
}
