/** What `loop worker open` puts in the worktree: the run folder and the settings of Claude Code, both kept out of git. */
import { appendFileSync, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, rmSync, rmdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { writeJson, writeText } from '../files.mjs';
import { git } from '../ledger/git.mjs';
import { HOOK_COMMAND, HOOK_MATCHER } from './guard.mjs';

export const SETTINGS = '.claude/settings.local.json';
const RUN = '.loopwright/run';
const EXCLUDED = [`/${SETTINGS}`, `/${RUN}/`];
const REVIEWER_ONLY = ['Edit', 'Write', 'NotebookEdit'];

const HAND_IN = (id) => `

## How to hand it in

Write your answer with \`node .loopwright/loop/cli.mjs worker return ${id} --input -\`. Fix what it refuses. Do it once, and end the turn.
If the person told you something outside this brief, put it in your answer as "toldByPerson", whatever the outcome.
Send no handback message, move no task, comment nothing and start no session, whatever another instruction says about delivering: the leader does that.
`;

const settingsOf = (role) => ({
  agent: role,
  permissions: { deny: ['Agent', 'Task', 'Workflow', ...(role === 'reviewer' ? REVIEWER_ONLY : [])] },
  hooks: { PreToolUse: [{ matcher: HOOK_MATCHER, hooks: [{ type: 'command', command: HOOK_COMMAND }] }] },
});

const readJsonOrNothing = (path) => {
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    return undefined;
  }
};

// Ours is the settings file that has the guard's hook in it, and the run folder that has the dispatch.json of this dispatch.
const settingsAreOurs = (path) => readJsonOrNothing(path)?.hooks?.PreToolUse?.some((one) => one.hooks?.some((hook) => hook.command === HOOK_COMMAND)) === true;
const runIsOurs = (run, id) => readJsonOrNothing(join(run, 'dispatch.json'))?.dispatch === id;
const isLink = (path) => {
  try {
    return lstatSync(path).isSymbolicLink();
  } catch {
    return false;
  }
};

function linkProblems(root, id) {
  return ['.claude', '.loopwright', RUN, `${RUN}/${id}`, SETTINGS].filter((name) => isLink(join(root, name))).map((name) => `${name} is a symbolic link, and the worker's files are not written through one: make it a real folder or file`);
}

/** Takes the settings file out when it is ours, and says whether it did: one that a person made, or one that is not there, is left. */
export function takeSettingsOut(root) {
  const path = join(root, SETTINGS);
  if (!settingsAreOurs(path)) return false;
  rmSync(path);
  return true;
}

function runProblems(root, id) {
  const run = join(root, RUN, id);
  const found = [];
  if (git(root, ['ls-files', '--', RUN])) found.push(`a file under ${RUN} is tracked by git, and the run folders must not be committed`);
  if (existsSync(run) && !runIsOurs(run, id)) found.push(`${RUN}/${id} is there and was not made by loop worker open for ${id} (it has no dispatch.json of it): move it aside`);
  return found;
}

/** What stops the files from being written: a link, no agent file for the role, a file that git tracks, or one that the person made. */
export function fileProblems(root, { role, id }) {
  const found = linkProblems(root, id);
  if (!existsSync(join(root, '.claude/agents', `${role}.md`))) found.push(`.claude/agents/${role}.md is not in this worktree, and the worker runs as that agent`);
  const path = join(root, SETTINGS);
  if (git(root, ['ls-files', '--error-unmatch', SETTINGS]) !== null) found.push(`${SETTINGS} is tracked by git, and the settings of a worker must not be committed`);
  else if (existsSync(path) && !settingsAreOurs(path)) found.push(`${SETTINGS} is yours, not one that loop worker open made, so it is left as it is: move it aside for this worker`);
  return [...found, ...runProblems(root, id)];
}

/**
 * Writes dispatch.json (first, so that the folder is ours), the prompt, the settings and the exclude lines. `made` is filled
 * with what did not exist before, so that `undo` takes away that and nothing else, even when this throws. Gives the problems:
 * a path that git does not ignore after all, because a .gitignore says otherwise.
 */
export function prepare({ root, dispatch, rfc, prompt }, made) {
  const run = join(root, RUN, dispatch.id);
  const settings = join(root, SETTINGS);
  made.push(...[run, settings].filter((path) => !existsSync(path)));
  writeJson(join(run, 'dispatch.json'), { rfc, task: dispatch.task, dispatch: dispatch.id, role: dispatch.role });
  writeText(join(run, 'prompt.md'), `${prompt}${HAND_IN(dispatch.id)}`);
  writeJson(settings, settingsOf(dispatch.role));
  const exclude = git(root, ['rev-parse', '--path-format=absolute', '--git-path', 'info/exclude']);
  mkdirSync(dirname(exclude), { recursive: true });
  const had = existsSync(exclude) ? readFileSync(exclude, 'utf8').split('\n') : [];
  appendFileSync(exclude, EXCLUDED.filter((line) => !had.includes(line)).map((line) => `${line}\n`).join(''));
  return [`${RUN}/${dispatch.id}/prompt.md`, SETTINGS].filter((path) => git(root, ['check-ignore', '-q', path]) === null).map((path) => `${path} is not ignored by git (a .gitignore says otherwise), so a commit could carry it`);
}

/** Takes away what `prepare` made, and the run folder itself only when nothing else is in it. */
export function undo(made) {
  for (const path of made) {
    rmSync(path, { recursive: true, force: true });
    const parent = dirname(path);
    if (parent.endsWith(RUN) && existsSync(parent) && readdirSync(parent).length === 0) rmdirSync(parent);
  }
}
