import { createHash } from 'node:crypto';
import { realpathSync } from 'node:fs';
import { hostname } from 'node:os';
import { resolve } from 'node:path';
import { TrackerError } from './errors.mjs';
import { repoName } from './repo.mjs';

// The name is not a secret, only a stable label: one clone and all its worktrees are one holder.
export const holderOf = (repo, host, commonDir) => `loopwright ${repo} ${createHash('sha256').update(`${host}\n${commonDir}`).digest('hex').slice(0, 8)}`;

// Worktrees share the git common dir, another clone or machine does not: that is what makes a lease the clone's.
export function holderName(ctx) {
  const found = ctx.exec('git', ['rev-parse', '--git-common-dir'], { cwd: ctx.root });
  if (found.status !== 0) throw new TrackerError('This folder is not a git checkout, so there is no clone to lease a task as. Run the command from the repository.');
  return holderOf(repoName(ctx), hostname(), realpathSync(resolve(ctx.root, found.stdout.trim())));
}
