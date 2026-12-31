/** What git tracks: the only files a survey reads, so that nothing ignored or built is ever counted. */
import { spawnSync } from 'node:child_process';
import { lstatSync } from 'node:fs';
import { join } from 'node:path';

const MAX_OUTPUT = 256 * 1024 * 1024;

function listFiles(root, flags) {
  const { status, stdout, stderr, error } = spawnSync('git', ['ls-files', '-z', ...flags], { cwd: root, encoding: 'utf8', maxBuffer: MAX_OUTPUT });
  if (error) throw error;
  if (status !== 0) throw new Error(`${root} is not a git repository, and a survey reads what git tracks. ${stderr.trim()}`);
  return stdout.split('\0').filter(Boolean);
}

/** Paths exactly as git prints them. `-z` keeps a name with a space, an accent or a newline whole. */
export const trackedFiles = (root) => listFiles(root, []);

/** What git knows or could add: tracked files and new ones that are not ignored, as long as they are on disk. */
export function knownFiles(root) {
  const there = (file) => {
    try {
      return lstatSync(join(root, file)) !== null;
    } catch {
      return false;
    }
  };
  return [...new Set(listFiles(root, ['--cached', '--others', '--exclude-standard']))].filter(there);
}
