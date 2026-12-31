import { ghClient, need } from './gh.mjs';

// Shared by every adapter: whether a PR merged, and where.
export async function readPull(ctx, number) {
  const pull = await ghClient(ctx).get(`pulls/${number}`);
  return { merged: pull.merged === true, base: need(pull.base?.ref, 'the base branch'), url: pull.html_url, body: typeof pull.body === 'string' ? pull.body : '' };
}

export async function defaultBranch(ctx) {
  return need((await ghClient(ctx).get('')).default_branch, 'the default branch');
}

const time = (text) => Date.parse(text);

/**
 * The PRs of this repository that changed since `since` (a time), newest change first, read page by page until one is older.
 * A PR from a fork is left out: it is not the work of this repository. `{ number, merged, open, base, url, body }`.
 */
export async function pullsSince(ctx, since) {
  const older = (pull) => time(pull.updated_at) < since;
  const found = await ghClient(ctx).list('pulls?state=all&sort=updated&direction=desc', (page) => older(page.at(-1)));
  return found
    .filter((pull) => !older(pull) && pull.head?.repo?.full_name && pull.head.repo.full_name === pull.base?.repo?.full_name)
    .map((pull) => ({ number: pull.number, merged: Boolean(pull.merged_at), open: pull.state === 'open', base: pull.base.ref, url: pull.html_url, body: pull.body }));
}
