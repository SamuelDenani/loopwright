// The issue that mirrors a card or a piece of the board. The board stays the truth; this file only asks GitHub.
import { TrackerError } from '../lib/errors.mjs';
import { ghClient, need } from '../lib/gh.mjs';
import { markerLine, markerOf } from '../lib/marker.mjs';
import { defaultBranch } from '../lib/pulls.mjs';
import { safe } from '../lib/safe.mjs';
import { repoName } from '../lib/repo.mjs';
import { findByCard, findByPiece, missing, setMirror } from '../lib/rfc-folder.mjs';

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

const ENDED = ['done', 'abandoned'];
const REASON = { done: 'completed', abandoned: 'not_planned' };

// One issue against the board's status. Says what it did or found; nothing when they agree.
async function compare(env, { number, ref, label, status, since, slug, issues, again }) {
  const { ctx } = env;
  const gh = ghClient(ctx);
  const shown = number ? `#${number}` : ref;
  if (!number) {
    const found = await findMirror(gh, { label, ref, since });
    if (!found) return [`${shown}: no issue is recorded for ${ref}, and none carries its marker. Run \`${again}\` to make it. Nothing was made.`];
    setMirror(ctx.root, slug, label === 'rfc' ? null : ref, { issues, issue: String(found.number) });
    return [`#${found.number}: taken as the issue of ${ref}, and recorded in index.json.`];
  }
  let issue;
  try {
    issue = await gh.get(`issues/${number}`);
  } catch (error) {
    if ([404, 410].includes(error.http)) return [`#${number} (${ref}) is gone from GitHub. Nothing was made: run \`${again}\` to make a new one.`];
    if (error.http === 301) return [`#${number} (${ref}) moved to another repository. Left alone.`];
    throw error;
  }
  if (issue.pull_request || (issue.repository_url && !issue.repository_url.toLowerCase().endsWith(`/${issues.toLowerCase()}`))) return [`#${number} (${ref}) moved: it is not an issue of ${issues} any more. Left alone.`];
  if (ENDED.includes(status)) {
    if (issue.state === 'closed') return [];
    if (issue.state_reason === 'reopened') return [`#${number} (${ref}) was reopened by a person, though ${ref} is ${status}. Left alone.`];
    await gh.send('PATCH', `issues/${number}`, { state: 'closed', state_reason: REASON[status] });
    return [`#${number} (${ref}): closed as ${REASON[status].replace('_', ' ')}, because ${ref} is ${status}.`];
  }
  return issue.state === 'closed' ? [`#${number} (${ref}) was closed by a person, but ${ref} is ${safe(status)}. Left alone.`] : [];
}

// After the tasks: the issue of the card and of each task on the board, against the board's status (`read` is the card, read again).
export async function syncIssues(env, folder, rfc, read) {
  const { index, slug } = folder;
  const repo = repoName(env.ctx);
  const items = [{ number: index.issue, ref: rfc, label: 'rfc', status: read.card.status, issues: index.issues ?? repo, again: `tracker write ${rfc} --body-file <file>` }];
  if (index.issue) {
    for (const task of index.tasks) {
      const found = read.pieces.find((piece) => piece.id === task.ref);
      if (found) items.push({ number: task.issue, ref: task.ref, label: 'task', status: found.status, issues: task.issues ?? index.issues ?? repo, again: `tracker add-task ${rfc} --title "${task.title}" --body-file <file>` });
    }
  }
  const lines = [];
  for (const item of items) {
    if (item.issues.toLowerCase() !== repo.toLowerCase()) continue;
    try {
      lines.push(...(await compare(env, { ...item, since: read.card.createdAt, slug })));
    } catch (error) {
      if (!(error instanceof TrackerError)) throw error;
      lines.push(`#${item.number ?? item.ref} could not be checked (${error.message})`);
    }
  }
  return lines;
}
