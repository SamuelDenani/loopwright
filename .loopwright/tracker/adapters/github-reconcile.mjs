// reconcile on GitHub issues: the sub-issues of an RFC against the PRs that close them. The RFC issue itself is never touched.
import { pullsSince } from '../lib/pulls.mjs';
import { reconcileTasks } from '../lib/reconcile.mjs';
import { trailersOf } from '../lib/trailers.mjs';
import { getIssue, stateOf } from './github-read.mjs';

// `finish(ref, { pr })` is the adapter's own, so an issue is closed by the same code as `tracker finish`.
export async function reconcile(gh, ctx, rfc, finish) {
  const issue = await getIssue(gh, rfc);
  const pulls = await pullsSince(ctx, Date.parse(issue.created_at) || 0);
  // A sub-issue of another repository is not ours to close.
  const subs = (await gh.list(`issues/${issue.number}/sub_issues`)).filter((sub) => sub.repository_url === issue.repository_url);
  // An issue that a person reopened is theirs again: a merged PR does not close it a second time.
  const tasks = subs.map((sub) => ({
    ref: String(sub.number), shown: `#${sub.number}`, state: stateOf(sub), landing: false, names: [String(sub.number)],
    held: sub.state === 'open' && sub.state_reason === 'reopened' ? 'a person reopened it' : undefined,
  }));
  return reconcileTasks({
    rfc: `#${issue.number}`, tasks, pulls, names: (pull) => trailersOf(pull.body).github,
    finish: (task, pull) => finish(task.ref, { pr: pull.number }),
  });
}
