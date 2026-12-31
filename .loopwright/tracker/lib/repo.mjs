import { TrackerError } from './errors.mjs';

// `owner/name` from the origin remote (https, ssh or scp form). Asks git only, never the network.
export function repoName(ctx) {
  const result = ctx.exec('git', ['remote', 'get-url', 'origin'], { cwd: ctx.root });
  const parts = result.status === 0 ? result.stdout.trim().replace(/\/+$/, '').replace(/\.git$/, '').split(/[/:]/).slice(-2) : [];
  if (parts.length === 2 && parts.every((part) => /^[\w.-]+$/.test(part))) return parts.join('/');
  throw new TrackerError('Cannot tell which repository this is: git has no usable "origin" remote here. Add one (git remote add origin <url>), then try again.');
}
