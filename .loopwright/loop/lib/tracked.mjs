/** What git tracks: the only files a survey reads, so that nothing ignored or built is ever counted. */
import { spawnSync } from 'node:child_process';

const MAX_OUTPUT = 256 * 1024 * 1024;

/** Paths exactly as git prints them. `-z` keeps a name with a space, an accent or a newline whole. */
export function trackedFiles(root) {
  const { status, stdout, stderr, error } = spawnSync('git', ['ls-files', '-z'], { cwd: root, encoding: 'utf8', maxBuffer: MAX_OUTPUT });
  if (error) throw error;
  if (status !== 0) throw new Error(`${root} is not a git repository, and a survey reads what git tracks. ${stderr.trim()}`);
  return stdout.split('\0').filter(Boolean);
}
