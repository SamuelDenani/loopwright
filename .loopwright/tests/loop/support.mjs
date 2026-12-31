/** Shared by the loop tests: a throw-away repo, and a way to call a command with no process around it. */
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { runLoop } from '../../loop/cli.mjs';
import { exec as realExec } from '../../tracker/lib/context.mjs';

export function git(root, ...args) {
  const { status, stdout, stderr } = spawnSync('git', args, { cwd: root, encoding: 'utf8' });
  if (status !== 0) throw new Error(`git ${args.join(' ')}: ${stderr}`);
  return stdout;
}

/** `files` maps a path to its text, or to an object that is written as JSON. */
export function writeFiles(root, files) {
  for (const [path, content] of Object.entries(files)) {
    const target = join(root, path);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, typeof content === 'string' ? content : JSON.stringify(content));
  }
}

/** A git repo in a temporary folder, with `files` committed. */
export function makeRepo(files = {}) {
  const root = mkdtempSync(join(tmpdir(), 'lw-loop-'));
  git(root, 'init', '-q', '-b', 'main');
  git(root, 'config', 'user.name', 't');
  git(root, 'config', 'user.email', 't@example.com');
  writeFiles(root, files);
  git(root, 'add', '-A');
  git(root, 'commit', '-q', '--allow-empty', '-m', 'start');
  return root;
}

/**
 * `loop <argv>` in `root`. Every other part of the ctx has a default that touches nothing real: the PATH is a
 * folder that does not exist, so a real `agentop` or `gh` on this machine can never be found.
 */
export function callLoop(argv, { root, home = join(root, '.home'), env = { PATH: join(root, '.no-bin') }, exec = realExec, now = new Date('2026-01-02T03:04:05Z'), stdin = '' }) {
  return runLoop(argv, { root, home, env, exec, now, stdin: () => stdin });
}
