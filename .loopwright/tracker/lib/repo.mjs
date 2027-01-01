import { repoOf } from '../../scripts/lib/repo.mjs';
import { TrackerError } from './errors.mjs';

// `owner/name` from the origin remote (https, ssh or scp form). Asks git only, never the network.
export function repoName(ctx) {
  const repo = repoOf((file, args) => ctx.exec(file, args, { cwd: ctx.root }), 'origin');
  if (repo) return repo;
  throw new TrackerError('Cannot tell which repository this is: git has no usable "origin" remote here. Add one (git remote add origin <url>), then try again.');
}

const GH_ORDER = ['upstream', 'github', 'origin'];

// What a bare `gh` means here: GH_REPO, else an explicit `gh-resolved` owner/repo, else the remote marked `base`,
// else gh's own order of remotes. Asks git only. Null when nothing names a repository.
export function bareGhRepo(ctx) {
  if (ctx.env.GH_REPO) return ctx.env.GH_REPO;
  return ghDefault(ctx);
}

// The same, leaving GH_REPO out: what a bare `gh` would mean once it is unset.
export function ghDefault(ctx) {
  const run = (...args) => ctx.exec('git', args, { cwd: ctx.root });
  const resolved = Object.fromEntries(
    run('config', '--get-regexp', '^remote\\..*\\.gh-resolved$').stdout
      .split('\n')
      .map((line) => /^remote\.(.+)\.gh-resolved (\S+)$/.exec(line))
      .filter(Boolean)
      .map(([, name, value]) => [name, value]),
  );
  const explicit = Object.values(resolved).find((value) => value.includes('/'));
  if (explicit) return explicit;
  const names = run('remote').stdout.split('\n').filter(Boolean);
  const base = names.find((name) => resolved[name] === 'base');
  const pick = base ?? GH_ORDER.find((name) => names.includes(name)) ?? names[0];
  return pick ? repoOf((file, args) => ctx.exec(file, args, { cwd: ctx.root }), pick) : null;
}
