import { TrackerError } from '../lib/errors.mjs';
import { repoName } from '../lib/repo.mjs';
import { findByCard, findByPiece, missing, setMirror } from '../lib/rfc-folder.mjs';

export const UPSTREAM = /^([\w.-]+\/[\w.-]+)#([1-9]\d*)$/;

const firstLine = (text) => (text ?? '').trim().split('\n')[0];

// One read of an issue in another repository; nothing is ever written there.
export async function readUpstream(ctx, spec) {
  const [, repo, number] = UPSTREAM.exec(spec);
  const path = `repos/${repo}/issues/${number}`;
  const result = await ctx.exec('gh', ['api', path], { cwd: ctx.root });
  if (result.error) throw new TrackerError(`gh could not run (${result.error.message}). Check the GitHub CLI install, then try again. Nothing was recorded.`, 3);
  if (result.status !== 0) {
    const http = Number(/HTTP (\d{3})/.exec(result.stderr ?? '')?.[1]);
    if (http === 404 || http === 410) throw new TrackerError(`${spec} does not exist, or this login cannot see it: check the reference, and run \`gh auth status\`. Nothing was recorded.`, 1);
    throw new TrackerError(`GitHub did not answer for ${spec} (${firstLine(result.stderr)}). Check \`gh auth status\` and the connection, then try again. Nothing was recorded.`, 3);
  }
  let body;
  try {
    body = JSON.parse(result.stdout);
  } catch {
    body = null;
  }
  if (body === null || typeof body !== 'object' || Array.isArray(body)) {
    throw new TrackerError(`GitHub answered ${spec} with something that is not an issue. Try again; if it keeps happening, update the GitHub CLI. Nothing was recorded.`, 3);
  }
  if (body.pull_request) throw new TrackerError(`${spec} is a pull request, not an issue. Link the issue it closes instead. Nothing was recorded.`, 1);
  return { title: body.title };
}

/** The exit 1 for a plain GitHub issue: it has no RFC folder to record a link in. */
export const plainIssue = (ref) => new TrackerError(`#${ref} is a plain GitHub issue: a plain GitHub issue has no RFC folder to record an upstream link in. Use the reference of a card or task from the board. Nothing was recorded.`, 1);

// Order: origin refused, folder found, issue read, and only then recorded, so a refusal records nothing.
export async function link(ctx, ref, { issue }) {
  const [, repo] = UPSTREAM.exec(issue);
  if (repo.toLowerCase() === repoName(ctx).toLowerCase()) {
    throw new TrackerError(`${issue} is in origin (${repoName(ctx)}), not upstream. Link an issue of the other repository. Nothing was recorded.`, 1);
  }
  const card = findByCard(ctx.root, ref);
  const found = card ?? findByPiece(ctx.root, ref);
  if (!found) throw missing(ref);
  const { title } = await readUpstream(ctx, issue);
  setMirror(ctx.root, found.slug, card ? null : ref, { upstream: issue });
  return `linked ${ref} to ${issue}: ${title}`;
}

/** The `Closes #N` line of the upstream issue that a task, else its RFC, links in `repo`. */
export function upstreamLine(ctx, ref, repo) {
  const found = findByCard(ctx.root, ref) ?? findByPiece(ctx.root, ref);
  if (!found) throw missing(ref);
  const hit = [found.task?.upstream, found.index.upstream].find((spec) => spec?.split('#')[0].toLowerCase() === repo.toLowerCase());
  if (!hit) throw new TrackerError(`${ref} has no upstream issue in ${repo}. Link it first: tracker link ${ref} --issue ${repo}#<number>`, 1);
  return `Closes #${hit.split('#')[1]}`;
}
