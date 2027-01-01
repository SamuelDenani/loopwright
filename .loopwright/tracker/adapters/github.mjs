import { TrackerError } from '../lib/errors.mjs';
import { ghClient, need } from '../lib/gh.mjs';
import { number } from '../lib/refs.mjs';
import { readPull, defaultBranch } from '../lib/pulls.mjs';
import { getIssue, showIssue } from './github-read.mjs';
import { reconcile } from './github-reconcile.mjs';
import { plainIssue } from './upstream.mjs';

const ORIGINAL = '## Original deliberation (pre-refinement)';
const NOTHING = 'nothing to do on GitHub issues';
const created = (issue) => `${issue.number}\n${issue.html_url}`;

async function write(gh, ref, { body }) {
  const issue = await getIssue(gh, ref);
  const comments = await gh.list(`issues/${issue.number}/comments`);
  const kept = comments.some((comment) => comment.body?.startsWith(ORIGINAL));
  if (!kept) await gh.send('POST', `issues/${issue.number}/comments`, { body: `${ORIGINAL}\n\n${issue.body ?? ''}` });
  await gh.send('PATCH', `issues/${issue.number}`, { body });
  return `wrote #${issue.number}${kept ? '' : ', the first body is kept as a comment'}`;
}

// Blockers are read first, so a wrong one fails before anything is created.
async function addTask(gh, ref, { title, body, blockedBy, labels }) {
  const rfc = await getIssue(gh, ref);
  const blockers = [];
  for (const blocker of blockedBy) blockers.push(await getIssue(gh, blocker));
  const task = await gh.send('POST', 'issues', {
    title: title.startsWith('Task: ') ? title : `Task: ${title}`, body, labels: [...new Set(['task', ...labels])],
  });
  const links = [
    [`a sub-issue of #${rfc.number}`, `issues/${rfc.number}/sub_issues`, { sub_issue_id: need(task.id, 'the id of the new issue') }],
    ...blockers.map((blocker) => [`blocked-by ${blocker.number}`, `issues/${task.number}/dependencies/blocked_by`, { issue_id: blocker.id }]),
  ];
  for (const [what, path, payload] of links) {
    try {
      await gh.send('POST', path, payload);
    } catch (error) {
      throw new TrackerError(`Created #${task.number} (${task.html_url}), but this link failed: ${what} (${error.message}). Do not create it again: add the missing link on GitHub.`, error.code);
    }
  }
  return created(task);
}

async function finish(gh, ctx, ref, { pr }) {
  const issue = await getIssue(gh, ref);
  const pull = await readPull(ctx, pr);
  if (!pull.merged) throw new TrackerError(`PR #${pr} is not merged (${pull.url}). Merge it first, then run finish again.`, 1);
  if (issue.state === 'closed') return `#${issue.number} is already closed, nothing to do`;
  const done = `done in #${pr}, merged into ${pull.base}`;
  await gh.send('POST', `issues/${issue.number}/comments`, { body: done });
  await gh.send('PATCH', `issues/${issue.number}`, { state: 'closed', state_reason: 'completed' });
  return `closed #${issue.number}: ${done}`;
}

// A comment id belongs to some issue, not necessarily this one: refuse before overwriting somebody else's text.
async function ownComment(gh, id, ref) {
  const found = await gh.get(`issues/comments/${id}`);
  const owner = need(/\/issues\/(\d+)$/.exec(need(found.issue_url, 'the issue of the comment'))?.[1], 'the issue of the comment');
  if (owner !== ref) throw new TrackerError(`Comment ${id} belongs to issue #${owner}, not to #${ref}, so it was not edited. Check the id: it is the first line printed when the comment was posted.`, 1);
}

// Line one is the comment's id, to hand back as --replace; line two its address.
async function comment(gh, ref, { body, replace }) {
  let sent;
  if (replace) {
    const id = number(replace);
    await ownComment(gh, id, ref);
    sent = await gh.send('PATCH', `issues/comments/${id}`, { body });
  } else {
    sent = await gh.send('POST', `issues/${ref}/comments`, { body });
  }
  return `${need(sent.id, 'the id of the comment')}\n${sent.html_url}`;
}

export function githubAdapter(ctx) {
  const gh = ghClient(ctx);
  const nothing = async () => NOTHING;
  // Reads the issue first, so a mirror is refused before anything is written.
  const read = (fn) => async (ref, ...rest) => {
    await getIssue(gh, ref);
    return fn(ref, ...rest);
  };
  return {
    check: async () => `github: ${need((await gh.get('')).full_name, 'the repository name')} answers`,
    show: (ref) => showIssue(gh, ref),
    text: async (ref) => (await getIssue(gh, ref)).body ?? '',
    createRfc: async ({ title, body }) => created(await gh.send('POST', 'issues', { title, body, labels: ['rfc'] })),
    write: (ref, options) => write(gh, ref, options),
    addTask: (ref, options) => addTask(gh, ref, options),
    comment: read((ref, options) => comment(gh, ref, options)),
    block: read((ref, { reason }) => comment(gh, ref, { body: `Blocked: ${reason}` })),
    trailer: read(async (ref, { base, repo }) => {
      if (repo) throw plainIssue(ref);
      return `${base === await defaultBranch(ctx) ? 'Closes' : 'Part of'} #${ref}`;
    }),
    link: read(async (ref) => { throw plainIssue(ref); }),
    finish: (ref, options) => finish(gh, ctx, ref, options),
    reconcile: (ref) => reconcile(gh, ctx, ref, (task, options) => finish(gh, ctx, task, options)),
    start: read(nothing), renew: read(nothing), release: read(nothing), pr: read(nothing),
  };
}
