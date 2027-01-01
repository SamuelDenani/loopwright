// The issue that mirrors a card or a piece of the board. The board stays the truth; this file only asks GitHub.
import { TrackerError } from '../lib/errors.mjs';
import { ghClient, need } from '../lib/gh.mjs';
import { markerLine, markerOf } from '../lib/marker.mjs';
import { defaultBranch } from '../lib/pulls.mjs';
import { repoName } from '../lib/repo.mjs';
import { findByCard, findByPiece, missing } from '../lib/rfc-folder.mjs';

// The two refusals that come before anything is written. `folder` is the RFC folder ({ index }) when there is one.
export async function ready({ ctx }, folder) {
  const repo = repoName(ctx);
  const { has_issues: hasIssues } = await ghClient(ctx).get('');
  if (hasIssues === false) {
    throw new TrackerError(`Issues are turned off in ${repo}, so the mirror issue cannot be made. Turn them on at https://github.com/${repo}/settings (Features, Issues), then try again. Nothing was written.`, 1);
  }
  const named = folder?.index?.issues;
  if (named && named.toLowerCase() !== repo.toLowerCase()) {
    throw new TrackerError(`This RFC folder mirrors its issues in ${named}, but origin is ${repo}. Run this command from a clone of ${named}. Nothing was written.`, 1);
  }
}

export const issueBody = ({ summary, path, ref }) => `${summary}\n\nApproved text: ${path}\n\n${markerLine(ref)}`;

// Only an issue whose marker a trusted author wrote counts (markerOf), so a copied marker is not adopted.
export async function findMirror(gh, { label, ref, since }) {
  const issues = await gh.list(`issues?labels=${encodeURIComponent(label)}&state=all&since=${encodeURIComponent(since)}`);
  return issues.find((issue) => !issue.pull_request && markerOf(issue) === ref) ?? null;
}

// `written` says what the command has written already, `again` is the command to run to go on: a failure here is exit 3 and says both.
export async function mirrorIssue(env, { label, labels = [], title, summary, path, ref, since, parent, written, again }) {
  const gh = ghClient(env.ctx);
  let issue = null;
  try {
    issue = await findMirror(gh, { label, ref, since });
    issue ??= await gh.send('POST', 'issues', {
      title, body: issueBody({ summary, path, ref }), labels: [...new Set([label, ...labels])],
    });
    if (parent !== undefined && !issue.parent_issue_url) {
      await gh.send('POST', `issues/${parent}/sub_issues`, { sub_issue_id: need(issue.id, 'the id of the new issue') });
    }
    return { number: String(issue.number), url: issue.html_url };
  } catch (error) {
    const state = issue ? `the issue #${issue.number} is already there but is not linked under #${parent}` : 'the issue may or may not have been made (running it again adopts it by its marker if it was)';
    throw new TrackerError(`${written}, but ${state} (${error.message}). Run \`${again}\` to go on.`, 3);
  }
}

// The last write, the number in index.json: a disk that refuses it is exit 3 too, and the issue is already made.
export function record(made, { written, again }, act) {
  try {
    act();
  } catch (error) {
    throw new TrackerError(`${written}, and the issue ${made.url} is made, but index.json could not record it (${error.message}). Run \`${again}\` to go on.`, 3);
  }
}

// The lines a PR body carries for a task: the issue it closes (or is part of) when the task is mirrored, and its own ref.
export async function trailer(env, ref, { base }) {
  const { ctx } = env;
  const hit = findByPiece(ctx.root, ref) ?? findByCard(ctx.root, ref);
  const mirrored = hit ? Boolean(hit.index.issue) || (ref.startsWith('t-') && env.mirrored) : env.mirrored;
  const line = `Loopwright-Task: agentask:${ref}`;
  if (!mirrored) return line;
  if (!hit) throw missing(ref);
  const number = hit.task ? hit.task.issue : hit.index.issue;
  if (!number) {
    const again = hit.task
      ? `tracker add-task ${hit.index.card} --title "${hit.task.title}" --body-file <file>`
      : `tracker write ${hit.index.card} --body-file <file>`;
    throw new TrackerError(`${ref} has no issue yet, so the PR cannot name one. Run \`${again}\` to make it, then ask again. Nothing was written.`, 1);
  }
  return [`${base === (await defaultBranch(ctx)) ? 'Closes' : 'Part of'} #${number}`, line].join('\n');
}

// After the board says done: close the issue that mirrors the task. GitHub failing is a line, never a failure: `finish` again, or `reconcile`, goes on.
export async function closeIssue(env, { piece, args: { pr, base } }) {
  const { ctx } = env;
  const hit = findByPiece(ctx.root, piece);
  if (!hit?.task || !hit.index.issue) return [];
  if ((hit.task.issues ?? hit.index.issues ?? repoName(ctx)).toLowerCase() !== repoName(ctx).toLowerCase()) return [];
  const number = hit.task.issue;
  if (!number) return [`${piece}'s issue is not recorded, so it was not closed. \`reconcile\` finds it.`];
  try {
    const gh = ghClient(ctx);
    if ((await gh.get(`issues/${number}`)).state === 'closed') return [];
    const done = `done in #${pr}, merged into ${base}`;
    if (!(await gh.list(`issues/${number}/comments`)).some((comment) => comment.body === done)) await gh.send('POST', `issues/${number}/comments`, { body: done });
    await gh.send('PATCH', `issues/${number}`, { state: 'closed', state_reason: 'completed' });
    return [`#${number}: closed, done in #${pr}`];
  } catch (error) {
    if (!(error instanceof TrackerError)) throw error;
    return [`#${number} is still open: ${error.message} Run finish again, or reconcile, to close it.`];
  }
}
