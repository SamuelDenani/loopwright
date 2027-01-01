import { repoOf } from '../../scripts/lib/repo.mjs';
import { TrackerError } from './errors.mjs';

// `owner/name` from the origin remote (https, ssh or scp form). Asks git only, never the network.
export function repoName(ctx) {
  const repo = repoOf((file, args) => ctx.exec(file, args, { cwd: ctx.root }), 'origin');
  if (repo) return repo;
  throw new TrackerError('Cannot tell which repository this is: git has no usable "origin" remote here. Add one (git remote add origin <url>), then try again.');
}
