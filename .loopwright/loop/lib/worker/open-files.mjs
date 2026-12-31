/** What `loop worker open` puts in the worktree: the run folder and the settings of Claude Code, both kept out of git. */
import { appendFileSync, existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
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

// Ours is the file that has the guard's hook in it.
function isOurs(path) {
  try {
    return JSON.parse(readFileSync(path, 'utf8')).hooks?.PreToolUse?.some((one) => one.hooks?.some((hook) => hook.command === HOOK_COMMAND)) === true;
  } catch {
    return false;
  }
}

/** Takes the settings file out when it is ours, and says whether it did: one that a person made, or one that is not there, is left. */
export function takeSettingsOut(root) {
  const path = join(root, SETTINGS);
  if (!isOurs(path)) return false;
  rmSync(path);
  return true;
}

/** What stops the files from being written: no agent file for the role, a settings file that git tracks, or one that the person made. */
export function fileProblems(root, role) {
  const found = [];
  if (!existsSync(join(root, '.claude/agents', `${role}.md`))) found.push(`.claude/agents/${role}.md is not in this worktree, and the worker runs as that agent`);
  const path = join(root, SETTINGS);
  if (git(root, ['ls-files', '--error-unmatch', SETTINGS]) !== null) found.push(`${SETTINGS} is tracked by git, and the settings of a worker must not be committed`);
  else if (existsSync(path) && !isOurs(path)) found.push(`${SETTINGS} is yours, not one that loop worker open made, so it is left as it is: move it aside for this worker`);
  return found;
}

/** The first folder of `path` that is not there yet, or undefined. */
const missing = (path) => (existsSync(path) ? undefined : (missing(dirname(path)) ?? path));

/** Writes the prompt, dispatch.json, the settings and the exclude lines. Gives the paths this call made, for `undo`. */
export function prepare({ root, dispatch, rfc, prompt }) {
  const run = join(root, RUN, dispatch.id);
  const settings = join(root, SETTINGS);
  const made = [missing(run), missing(settings)].filter(Boolean);
  writeText(join(run, 'prompt.md'), `${prompt}${HAND_IN(dispatch.id)}`);
  writeJson(join(run, 'dispatch.json'), { rfc, task: dispatch.task, dispatch: dispatch.id, role: dispatch.role });
  writeJson(settings, settingsOf(dispatch.role));
  const exclude = git(root, ['rev-parse', '--path-format=absolute', '--git-path', 'info/exclude']);
  mkdirSync(dirname(exclude), { recursive: true });
  const had = existsSync(exclude) ? readFileSync(exclude, 'utf8').split('\n') : [];
  appendFileSync(exclude, EXCLUDED.filter((line) => !had.includes(line)).map((line) => `${line}\n`).join(''));
  return made;
}

export const undo = (made) => made.forEach((path) => rmSync(path, { recursive: true, force: true }));
