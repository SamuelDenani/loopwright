// The issue that mirrors a card or a piece of the board. The board stays the truth; this file only asks GitHub.
import { TrackerError } from '../lib/errors.mjs';
import { ghClient, need } from '../lib/gh.mjs';
import { markerLine, markerOf } from '../lib/marker.mjs';
import { repoName } from '../lib/repo.mjs';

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
    const state = issue ? `the issue #${issue.number} is already there but is not linked under #${parent}` : 'the issue was not made';
    throw new TrackerError(`${written}, but ${state} (${error.message}). Run \`${again}\` to go on.`, 3);
  }
}
