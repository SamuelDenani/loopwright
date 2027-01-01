// Reading issues: the part of the GitHub adapter that never writes.
import { TrackerError } from '../lib/errors.mjs';
import { markerOf, mirrorRefusal } from '../lib/marker.mjs';

const namesOf = (issue) => (issue.labels ?? []).map((label) => label.name);

export const stateOf = (issue) => {
  if (issue.state === 'open') return 'open';
  return ['not_planned', 'duplicate'].includes(issue.state_reason) ? 'abandoned' : 'done';
};

// An issue of this repository is its bare number; one of another repository carries its owner and name.
function refOf(issue, home) {
  if (!issue.repository_url || issue.repository_url === home) return String(issue.number);
  const [owner, repo] = issue.repository_url.split('/').slice(-2);
  return `${owner}/${repo}#${issue.number}`;
}

export async function getIssue(gh, ref) {
  const issue = await gh.get(`issues/${ref}`);
  if (issue.pull_request) throw new TrackerError(`#${ref} is a pull request, not an issue. Use the number of the issue it belongs to.`, 1);
  const mirrored = markerOf(issue);
  if (mirrored) throw mirrorRefusal(String(issue.number), mirrored);
  return issue;
}

async function blockersOf(gh, issue, home) {
  if (!issue.issue_dependencies_summary?.total_blocked_by) return [];
  const blockers = await gh.list(`issues/${issue.number}/dependencies/blocked_by`);
  return blockers.map((blocker) => ({ ref: refOf(blocker, home), state: stateOf(blocker) }));
}

async function parentOf(gh, issue, home) {
  if (!issue.parent_issue_url) return null;
  try {
    const parent = await gh.get(`issues/${issue.number}/parent`);
    return { ref: refOf(parent, home), title: parent.title };
  } catch (error) {
    if (error.http === 404) return null;
    throw error;
  }
}

export async function showIssue(gh, ref) {
  const issue = await getIssue(gh, ref);
  const home = issue.repository_url;
  const tasks = [];
  for (const task of await gh.list(`issues/${issue.number}/sub_issues`)) {
    tasks.push({ ref: refOf(task, home), title: task.title, state: stateOf(task), labels: namesOf(task), blockedBy: await blockersOf(gh, task, home) });
  }
  const names = namesOf(issue);
  return {
    ref: String(issue.number), tracker: 'github', kind: ['rfc', 'task'].find((kind) => names.includes(kind)) ?? null,
    title: issue.title, state: stateOf(issue), url: issue.html_url, labels: names,
    parent: await parentOf(gh, issue, home), blockedBy: await blockersOf(gh, issue, home), tasks,
  };
}
