/**
 * The paths that a persona names, checked against the repo. A false refusal costs an agent run
 * and a miss lets a lie in. A token is taken when it reads as a path: it has a `/` or a known
 * file extension, and it is not a URL, a package, a host, a flag, a route, a placeholder or a
 * command. A path exists when git knows the file or could add it, or a folder of those files.
 *
 * - `path:line` (or `#L10`) always has to exist, with the rules of the map's evidence.
 * - A missing path with a `/` and a known extension at the end is refused, whatever its folders.
 * - With no extension, a missing path is refused only inside backticks and when its first folder exists.
 * - Absolute, from home, or climbing out with `..`: refused, to be written from the root of the repo.
 * shortcut: a command in a block of code, or in backticks with spaces, is not read; read it when a persona is found to hide a lie there.
 */
import { posix } from 'node:path';
import { checkEvidence, ignoredByGit } from './evidence.mjs';

const EXTENSIONS = new Set(`ts tsx js jsx mjs cjs json yml yaml md go py rs java kt rb php cs c h cpp hpp swift sql sh toml lock
  mod sum xml html css scss gradle proto graphql txt cfg ini env tf vue svelte dart ex exs erl scala lua zig`.split(/\s+/));
const SYSTEM_ROOTS = new Set(['Users', 'home', 'tmp', 'etc', 'var', 'usr', 'opt', 'private', 'root', 'mnt', 'srv']);
const SPLIT = /[\s`'"“”‘’(),;|[\]]+/;
const URL = /^(?:[a-z][a-z0-9+.-]*:\/\/|www\.)/i;
// Not a repo path: a flag, a package scope, a placeholder, a variable, an assignment, nothing but marks.
const NEVER = /^[-@]|[<>{}$%=]|^[\W_]*$/;
const WITH_LINE = /^(.+?):(\d+)(?::\d+)?$/;
const OUTSIDE = 'is outside the repo: write it from the root of the repo';

const lastPart = (path) => path.split('/').at(-1);
const extensionOf = (path) => lastPart(path).split('.').slice(1).at(-1)?.toLowerCase();
const hasExtension = (path) => EXTENSIONS.has(extensionOf(path));
const looksLikePath = (token) => token.includes('/') || hasExtension(token);
// A host is no folder of the repo: `github.com/x/y` is an import path.
const isHost = (path) => /^[\w-]+(?:\.[\w-]+)*\.[a-z]{2,}$/i.test(path.split('/')[0]) && !hasExtension(path.split('/')[0]);

function clean(raw) {
  let token = raw.replace(/^\*\*/, '').replace(/[*.,;:!?]+$/, '').replace(/#L(\d+)(?:-L?\d+)?$/, ':$1').replace(/(?:\.\.\.|\u2026)$/, '').replace(/[*.,;:!?]+$/, '');
  while (token.startsWith('./')) token = token.slice(2);
  return token.replace(/(.)\/$/, '$1');
}

/** What kind of mistake a path of the outside is, or null for a path that belongs to the repo to be looked up. */
function outsideKind(path, number) {
  if (path.startsWith('~/') || path.split('/').includes('..')) return 'outside';
  if (!path.startsWith('/')) return null;
  // An absolute token that is not a file or a system folder is a route (`/api/orders`).
  return number || hasExtension(path) || SYSTEM_ROOTS.has(path.split('/')[1]) ? 'outside' : 'route';
}

/** Everything of a line that can be a path, as `{ path, number, ticked }` (`number` for a `path:line`). */
function candidatesOf(line, files) {
  const ticked = new Set([...line.matchAll(/`([^`\s]+)`/g)].map((found) => clean(found[1])));
  const text = line.replace(/`[^`]*\s[^`]*`/g, ' ');
  return text.split(SPLIT).filter(Boolean).map(clean).filter((token) => token !== '' && !URL.test(token) && !NEVER.test(token)).flatMap((token) => {
    const found = WITH_LINE.exec(token);
    const [path, number] = found && (looksLikePath(found[1]) || files.has(found[1])) ? [found[1], found[2]] : [token];
    const real = (number || (!token.includes(':') && looksLikePath(token))) && !isHost(path) && outsideKind(path, number) !== 'route';
    return real ? [{ path, number, ticked: ticked.has(token) }] : [];
  });
}

const GLOB_PARTS = { '**/': '(?:.*/)?', '**': '.*', '*': '[^/]*', '?': '[^/]' };
const globRegex = (glob) => new RegExp(`^${glob.replace(/\*\*\/|\*\*|\*|\?|[.+^${}()|[\]\\]/g, (part) => GLOB_PARTS[part] ?? `\\${part}`)}$`);

function existsIn(path, files) {
  if (/[*?]/.test(path)) return [...files].some((file) => globRegex(path).test(file));
  return files.has(path) || [...files].some((file) => file.startsWith(`${path}/`));
}

/** A path with `..` that never leaves the repo is fine to say another way, and the way is named. */
function insideWithDots(path) {
  const clean = posix.normalize(path);
  return path.split('/').includes('..') && !path.startsWith('~/') && !path.startsWith('/') && !clean.startsWith('..') ? `"${path}" has ..: write it without .., as "${clean}"` : null;
}

/** A path that is not there and that the text names as one: refused, and told why. */
function missingError({ path, ticked }, { root, folders }) {
  const sure = hasExtension(path) || (ticked && folders.has(path.split('/')[0]));
  if (!sure) return null;
  return ignoredByGit(root, path) ? `"${path}" is ignored by git, so it cannot be cited` : `"${path}" does not exist in this repo`;
}

/** The error of one candidate, or a falsy value. */
function errorOf(candidate, ctx) {
  const { path, number } = candidate;
  if (outsideKind(path, number)) return insideWithDots(path) ?? `"${path}" ${OUTSIDE}`;
  if (number) return checkEvidence(ctx.root, ctx.files, `${path}:${number}`).error;
  return existsIn(path, ctx.files) || !path.includes('/') ? null : missingError(candidate, ctx);
}

function lineProblems(line, number, ctx) {
  const problems = [];
  for (const candidate of candidatesOf(line, ctx.files)) {
    const key = candidate.number ? `${candidate.path}:${candidate.number}` : candidate.path;
    if (ctx.seen.has(key)) continue;
    ctx.seen.add(key);
    const error = errorOf(candidate, ctx);
    if (error) problems.push(`line ${number}: ${error}`);
  }
  return problems;
}

/** Problems of the paths in `text`, one per path, each with the line of the text that it is on. `known` is `knownFiles(root)`. */
export function pathProblems(text, { root, tracked }) {
  const ctx = { root, files: new Set(tracked), folders: new Set(tracked.filter((file) => file.includes('/')).map((file) => file.split('/')[0])), seen: new Set() };
  let fenced = false;
  return text.split('\n').flatMap((line, index) => {
    const fence = line.trim().startsWith('```');
    if (fence) fenced = !fenced;
    return fence || fenced ? [] : lineProblems(line, index + 1, ctx);
  });
}
