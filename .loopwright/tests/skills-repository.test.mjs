/** Every `gh` call of a shipped skill names the repository of origin, and no placeholder of it is left in what ships. */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ROOT, SKILLS, read } from './skills-support.mjs';

const PR_KINDS = ['create', 'list', 'view', 'checks', 'ready', 'edit'];
const NAMED = '<owner>/<repo>';

/** True when the `gh` call does not name the repository: a `gh pr` without `--repo`, a `gh repo view` with no `owner/repo`, a `gh api` whose path is not `repos/<owner>/<repo>/...`. */
export const BARE = (call) => {
  if (new RegExp(`^gh pr (${PR_KINDS.join('|')})\\b`).test(call)) return !/(--repo|-R)[ =]["']?[^\s{}/"']+\/[^\s{}/"']+/.test(call);
  if (/^gh repo view\b/.test(call)) return !/^gh repo view ["']?[^\s{}/"'-][^\s{}/"']*\/[^\s{}/"']+/.test(call);
  if (/^gh api\b/.test(call)) return !/^gh api ["']?repos\/[^\s{}/"']+\/[^\s{}/"']+\//.test(call);
  return false;
};

/** Every `gh` call of a text, with its words joined across lines and `\` continuations, cut where the call ends. */
const ghCalls = (text) => [...text.replace(/\\\n/g, ' ').replace(/\s+/g, ' ').matchAll(/\bgh (?:pr \w+|repo view|api)(?:(?! gh )[^`|;#)])*/g)].map(([call]) => call.trim());
const kind = (call) => call.match(/^gh (pr \w+|repo view|api)/)[1];
const named = (path) => ghCalls(read(path)).filter((call) => !BARE(call));
const kindsIn = (path) => ghCalls(read(path)).map(kind);
const skill = (name) => `.claude/skills/${name}/SKILL.md`;

describe('BARE', () => {
  it.each([
    ...PR_KINDS.map((k) => [`gh pr ${k} 3`, `gh pr ${k} 3 --repo ${NAMED}`]),
    ['gh repo view --json defaultBranchRef', `gh repo view ${NAMED} --json defaultBranchRef`],
    ['gh api repos/{owner}/{repo}/pulls/3/files', `gh api repos/${NAMED}/pulls/3/files`],
    ['gh api user', `gh api "repos/${NAMED}/commits/$SHA/status"`],
  ])('%s is bare and the same call with the repository is not', (without, withRepo) => {
    expect(BARE(without)).toBe(true);
    expect(BARE(withRepo)).toBe(false);
  });

  it('is not bare for a call that is not a kind it checks', () => {
    expect(BARE('gh auth status')).toBe(false);
  });
});

describe('the skills name the repository', () => {
  it.each(SKILLS)('%s has no bare gh call', (path) => {
    expect(ghCalls(read(path)).filter(BARE)).toEqual([]);
  });

  it('/execute-issue names it in gh pr create, both gh pr list and gh repo view', () => {
    const kinds = kindsIn(skill('execute-issue'));
    expect(named(skill('execute-issue')).map(kind)).toEqual(expect.arrayContaining(['pr create', 'repo view']));
    expect(kinds.filter((k) => k === 'pr list')).toHaveLength(2);
    expect(named(skill('execute-issue')).filter((c) => kind(c) === 'pr list')).toHaveLength(2);
  });

  it('/babysit-pr names it in gh pr view, checks, ready, edit and every gh api', () => {
    const path = skill('babysit-pr');
    expect(named(path).map(kind)).toEqual(expect.arrayContaining(['pr view', 'pr checks', 'pr ready', 'pr edit', 'api']));
    expect(kindsIn(path).filter((k) => k === 'api').length).toBeGreaterThan(0);
  });

  it('/onboard asks which repository first, and names it in gh pr create, gh pr list and gh repo view', () => {
    const text = read(skill('onboard'));
    expect(text.indexOf('node .loopwright/tracker/cli.mjs which')).toBeGreaterThan(-1);
    expect(text.indexOf('node .loopwright/tracker/cli.mjs which')).toBeLessThan(text.search(/\bgh (pr|repo|api)\b/));
    expect(named(skill('onboard')).map(kind)).toEqual(expect.arrayContaining(['pr create', 'pr list', 'repo view']));
  });

  it.each(['execute-issue', 'babysit-pr', 'onboard'])('/%s says where <owner>/<repo> comes from', (name) => {
    expect(read(skill(name))).toMatch(/<owner>\/<repo>[^.]*second line/);
  });
});

const SKIP = new Set(['node_modules', 'tests', 'run', 'reports', '.git']);
const filesUnder = (dir) => readdirSync(dir).flatMap((name) => {
  const path = join(dir, name);
  if (SKIP.has(name)) return [];
  return statSync(path).isDirectory() ? filesUnder(path) : [path];
});

describe('no placeholder of the repository ships', () => {
  it('has no {owner}/{repo} in .loopwright, .claude or setup.sh outside the tests', () => {
    const files = [...filesUnder(join(ROOT, '.loopwright')), ...filesUnder(join(ROOT, '.claude')), join(ROOT, 'setup.sh')];
    expect(files.filter((file) => readFileSync(file, 'utf8').includes('{owner}/{repo}')).map((f) => f.slice(ROOT.length + 1))).toEqual([]);
  });
});
