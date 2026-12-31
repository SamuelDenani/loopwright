import { ghClient, need } from './gh.mjs';

// Shared by every adapter: whether a PR merged, and where.
export async function readPull(ctx, number) {
  const pull = await ghClient(ctx).get(`pulls/${number}`);
  return { merged: pull.merged === true, base: need(pull.base?.ref, 'the base branch'), url: pull.html_url, body: typeof pull.body === 'string' ? pull.body : '' };
}

export async function defaultBranch(ctx) {
  return need((await ghClient(ctx).get('')).default_branch, 'the default branch');
}
