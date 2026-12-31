/** The skills and the agents drive the tracker, and name none: every call of it exists as written (A1, A2). */
import { describe, it, expect } from 'vitest';
import { parseArgs } from 'node:util';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { readdirSync } from 'node:fs';
import { AGENTS, ROOT, SKILLS, TRACKER_CLI, callsIn, flat, mentionsOf, read } from './skills-support.mjs';

const FILES = [...SKILLS, ...AGENTS];
const DIR = join(ROOT, '.loopwright/tracker/commands');
const NAMES = readdirSync(DIR).map((file) => file.replace(/\.mjs$/, ''));
const specs = Object.fromEntries(await Promise.all(NAMES.map(async (name) => [name, (await import(pathToFileURL(join(DIR, `${name}.mjs`)).href)).spec])));

/** What is wrong with a call, in words, or nothing: the command, its flags, its arguments and the flags it needs. */
export function wrongIn(words) {
  const [command, ...rest] = words;
  const spec = specs[command];
  if (spec === undefined) return `${command} is not a command of the tracker`;
  const defs = Object.fromEntries(Object.entries(spec.options).map(([key, { multiple }]) => [key, { type: 'string', multiple: Boolean(multiple) }]));
  let parsed;
  try {
    parsed = parseArgs({ args: rest, options: defs, strict: true, allowPositionals: true });
  } catch (error) {
    return error.message;
  }
  const missing = Object.entries(spec.options).filter(([key, { required }]) => required && parsed.values[key] === undefined).map(([key]) => `--${key}`);
  if (parsed.positionals.length !== spec.positionals.length) return `${command} takes ${spec.positionals.length} argument(s), the call has ${parsed.positionals.length}`;
  return missing.length > 0 ? `${command} needs ${missing.join(', ')}` : undefined;
}

const calls = FILES.flatMap((file) => callsIn(read(file), TRACKER_CLI).map(({ words }) => ({ file, words })));

/** What names GitHub issues, a board or an address: `gh` with flags before `issue`, `gh api` on an issues path, and the loopback. */
export const FORBIDDEN = /\bgh(\s+-{1,2}[\w-]+(=\S+|\s+[^\s-]\S*)?)*\s+issue\b|\bgh\s+api\b(?:[^\n\\]|\\\n)*\/issues|addSubIssue|graphql|agentistics|agentask|47291|localhost|127\.0\.0\.1|https?:\/\//i;

describe('A1: what the skills and the agents never name', () => {
  it.each(FILES)('%s names no tracker, no board and no address', (file) => {
    expect(read(file)).not.toMatch(FORBIDDEN);
  });

  it.each([
    'gh issue view 3', 'gh -R o/r issue list', 'gh --repo o/r issue list', 'gh\nissue view 3', 'gh --repo=o/r\n  issue view 3',
    'gh api repos/{owner}/{repo}/issues/3', 'gh api \\\n  "repos/{owner}/{repo}/issues/3/comments"', 'curl 127.0.0.1:47291', 'ws://localhost',
  ])('refuses %j, so that the check can fail', (sample) => {
    expect(sample).toMatch(FORBIDDEN);
  });

  it.each([
    'gh pr view 3 --json state', 'gh api repos/{owner}/{repo}/pulls/3/files --paginate', 'gh repo view --json defaultBranchRef', 'gh pr list --search "issue"',
  ])('lets %j through', (sample) => {
    expect(sample).not.toMatch(FORBIDDEN);
  });
});

describe('A2: the calls of the tracker in the skills and the agents', () => {
  it('are found: every mention of the CLI is a call, and there are many', () => {
    expect(FILES.filter((file) => mentionsOf(read(file), 'tracker') !== callsIn(read(file), TRACKER_CLI).length)).toEqual([]);
    expect(calls.length).toBeGreaterThan(25);
  });

  it('name a command that exists, with the flags and the arguments that it takes', () => {
    expect(calls.map(({ file, words }) => [file, words.join(' '), wrongIn(words)]).filter(([, , wrong]) => wrong)).toEqual([]);
  });

  it.each([
    [['comment', '<N>', '--body', 'x.md'], /Unknown option '--body'/],
    [['frobnicate', '<N>'], /not a command/],
    [['show'], /takes 1 argument/],
    [['add-task', '<N>', '--title', 'x'], /needs --body-file/],
    [['trailer', '<N>', '<M>', '--base', 'main'], /takes 1 argument/],
  ])('refuse %j, so that the check can fail', (words, why) => {
    expect(wrongIn(words)).toMatch(why);
  });

  it.each(['show', 'text', 'comment', 'write', 'add-task', 'create-rfc', 'start', 'renew', 'release', 'trailer', 'pr', 'block', 'finish', 'reconcile', 'which'])('use %s', (command) => {
    expect(calls.some(({ words }) => words[0] === command)).toBe(true);
  });
});

describe('what each skill asks first', () => {
  it.each(['grill-rfc', 'execute-issue', 'babysit-pr'])('/%s asks which tracker is in use, and says exit 3', (name) => {
    const text = read(`.claude/skills/${name}/SKILL.md`);
    expect(callsIn(text, TRACKER_CLI)[0].words).toEqual(['which']);
    expect(flat(`.claude/skills/${name}/SKILL.md`)).toMatch(/tracker could not be asked/);
  });
});

describe('what the review of #63 asked for', () => {
  const [execute, babysit, grill] = ['execute-issue', 'babysit-pr', 'grill-rfc'].map((name) => flat(`.claude/skills/${name}/SKILL.md`));

  it('/execute-issue starts the task before it makes the worktree, so that a refusal leaves none', () => {
    const fence = /```bash\n(node \.loopwright\/tracker\/cli\.mjs start <N>\n|git fetch origin\n)[^]*?```/.exec(read('.claude/skills/execute-issue/SKILL.md'))[0];
    expect(fence.indexOf('cli.mjs start')).toBeGreaterThan(-1);
    expect(fence.indexOf('cli.mjs start')).toBeLessThan(fence.indexOf('git worktree add'));
  });

  it.each([['/execute-issue', execute], ['/babysit-pr', babysit]])('%s says where the checkout is when docs/rfcs holds the text', (_, text) => {
    expect(text).toMatch(/`docs\/rfcs\/` holding the RFC's text,? (this|the coordinator's) checkout is on the RFC's feature branch, up to date with origin/);
  });

  it('/babysit-pr tells the PR of an RFC from the PR of a task, by `kind`', () => {
    expect(babysit).toMatch(/`kind` `rfc` \(branch `feat\/rfc-<RFC>-\.\.\.`\): the RFC's own PR, no task's/);
  });

  it.each([
    ['/execute-issue defines the ref of text', execute, /`text <ref>` prints the body of `<ref>`, `<N>` or the `ref` of an entry of `tasks`/],
    ['/execute-issue says what blockedBy is', execute, /`blockedBy` the `ref` of each entry of the `blockedBy` of `show`/],
    ['/execute-issue leaves out what depends on a blocker elsewhere', execute, /and so is each task that depends on it, until it is registered/],
    ['/grill-rfc says what the slug is', grill, /`<slug>` is the name of the `docs\/rfcs\/<slug>` folder/],
  ])('%s', (_, text, wording) => {
    expect(text).toMatch(wording);
  });

  it.each(['.claude/skills/execute-issue/SKILL.md', '.claude/skills/babysit-pr/SKILL.md'])('%s has no space before a semicolon', (file) => {
    expect(read(file)).not.toMatch(/ ;/);
  });

  it('the planner writes the reference of its RFC as the tracker prints it, and asks for a task, not an issue', () => {
    expect(read('.claude/agents/planner.md')).not.toMatch(/RFC: #<parent number>|task issue number/);
  });
});
