/**
 * Where an RFC's ledger is: `<home>/.loopwright/ledgers/<owner>/<repo>/rfc-<N>.jsonl`, with its
 * prompts in `rfc-<N>/<dispatch id>.md` beside it. Owner and repo come from the origin, or
 * `local/<folder of the main worktree>`, so that every worktree of a repo reaches the same file.
 */
import { readdirSync } from 'node:fs';
import { basename, join } from 'node:path';
import { git } from './git.mjs';
import { readRfc, sortIds } from './ids.mjs';

const PART = /^[a-z0-9._-]+$/;
const FILE = /^rfc-(\d+|t-[0-9a-f]+)\.jsonl$/;

/** `[owner, repo]` of an origin URL (https, ssh://, or the `[git@]host:owner/repo` form), or null. */
export function ownerRepoOf(url) {
  const path = url.replace(/^[a-z][a-z0-9+.-]*:\/\/[^/]*\//i, '').replace(/^(?:[^/@:]+@)?[^/:]+:/, '');
  // shortcut: the last two segments, so two groups that only differ above them share a ledger; upgrade when a host nests owners.
  const parts = path.replace(/\/+$/, '').replace(/\.git$/, '').split('/').filter(Boolean);
  return parts.length < 2 ? null : parts.slice(-2).map((part) => part.toLowerCase());
}

const NAME = 'it has to be [a-z0-9._-]+ and not "." or ".."';

function localName(root) {
  const first = git(root, ['worktree', 'list', '--porcelain'])?.split('\n').find((line) => line.startsWith('worktree '));
  if (first === undefined) throw new Error(`${root} is not a git repository, and the ledger is named after its folder`);
  return basename(first.slice('worktree '.length)).toLowerCase();
}

/** `{ owner, repo }` of the ledger of this repo, or `{ problems }` for a part that no folder may have. */
export function repoKey(root) {
  const url = git(root, ['remote', 'get-url', 'origin']);
  const found = url === null ? null : ownerRepoOf(url);
  const [owner, repo] = found ?? ['local', localName(root)];
  const bad = [owner, repo].find((part) => !PART.test(part) || part === '.' || part === '..');
  const hint = found === null ? 'Add an origin to this repo, or rename its folder.' : 'Fix the origin of this repo.';
  if (bad !== undefined) return { problems: [{ rule: 'ledger', what: `"${bad}" cannot be the name of a ledger folder: ${NAME}. ${hint}` }] };
  return { owner, repo };
}

export const ledgerDir = (home, { owner, repo }) => join(home, '.loopwright', 'ledgers', owner, repo);
export const ledgerFile = (home, key, rfc) => join(ledgerDir(home, key), `rfc-${rfc}.jsonl`);
export const promptFile = (home, key, rfc, id) => join(ledgerDir(home, key), `rfc-${rfc}`, `${id}.md`);

/** The RFCs that have a ledger in this repo: the numbers in order, then the cards. */
export function ledgersOf(home, key) {
  try {
    return sortIds(readdirSync(ledgerDir(home, key)).map((name) => readRfc(FILE.exec(name)?.[1])).filter((rfc) => rfc !== undefined));
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
}
