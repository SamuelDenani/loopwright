// Shared fixtures: a context with its own root, home and env, so the real machine never leaks in.
import { mkdtempSync, mkdirSync, writeFileSync, chmodSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const made = [];
const tmp = (name) => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), `tracker-${name}-`)));
  made.push(dir);
  return dir;
};

export const cleanup = () => made.splice(0).forEach((dir) => rmSync(dir, { recursive: true, force: true }));

// `user` is the text of ~/.loopwright/config.yml, `project` the content of config.json (object or text).
export function makeCtx({ user, project, env = {} } = {}) {
  const root = tmp('root');
  const home = tmp('home');
  mkdirSync(join(root, '.loopwright'), { recursive: true });
  if (project !== undefined) {
    writeFileSync(join(root, '.loopwright', 'config.json'), typeof project === 'string' ? project : JSON.stringify(project));
  }
  if (user !== undefined) {
    mkdirSync(join(home, '.loopwright'), { recursive: true });
    writeFileSync(join(home, '.loopwright', 'config.yml'), user);
  }
  const fetch = async () => { throw new Error('no network in tests'); };
  return { root, home, env: { PATH: '', ...env }, now: () => new Date(0), exec: () => ({ status: 0, stdout: '', stderr: '' }), fetch };
}

export function installCommand(dir) {
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'agentop'), '#!/bin/sh\n');
  chmodSync(join(dir, 'agentop'), 0o755);
}

export const installDataFolder = (home) => mkdirSync(join(home, '.agentistics'), { recursive: true });
