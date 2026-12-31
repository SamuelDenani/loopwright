/**
 * The paths that a persona names, checked against the repo. A false refusal costs an agent run
 * and a miss lets a lie in, so a token is taken only when it reads as a path of this repo: it
 * has a `/` or a known file extension, and it is not a URL, a package, a flag, a route, a
 * placeholder or a command. `path:line` always has to exist. Any other path has to exist when
 * its first folder is a tracked folder of the repo; when it could be a path or something else
 * (`and/or`, `dist/index.js`, `Node.js`) it passes.
 * shortcut: a command in a block of code, or in backticks with spaces, is not read; read it when a persona is found to hide a lie there.
 */
import { checkEvidence } from './evidence.mjs';

const EXTENSIONS = new Set(`ts tsx js jsx mjs cjs json yml yaml md go py rs java kt rb php cs c h cpp hpp swift sql sh toml lock
  mod sum xml html css scss gradle proto graphql txt cfg ini env tf vue svelte dart ex exs erl scala lua zig`.split(/\s+/));
const SPLIT = /[\s`'"“”‘’(),;|[\]]+/;
const URL = /^(?:[a-z][a-z0-9+.-]*:\/\/|www\.)/i;
// Not a repo path: a flag, an absolute path or a route, a package scope, a placeholder, a variable, an assignment.
const NEVER = /^[-/~@]|[<>{}$%=]|^[\W_]*$/;
const WITH_LINE = /^(.+?):(\d+)(?::\d+)?$/;

const extensionOf = (path) => path.split('/').at(-1).split('.').slice(1).at(-1)?.toLowerCase();
const looksLikePath = (token) => token.includes('/') || EXTENSIONS.has(extensionOf(token));

function clean(raw) {
  let token = raw.replace(/^\*\*/, '').replace(/\/\.\.\.$/, '/').replace(/[*.,;:!?]+$/, '');
  while (token.startsWith('./')) token = token.slice(2);
  return token.replace(/(.)\/$/, '$1');
}

/** Everything of a line that can be a path, as `{ path, number }` (`number` for a `path:line`). */
function candidatesOf(line, files) {
  const text = line.replace(/`[^`]*\s[^`]*`/g, ' ');
  return text.split(SPLIT).filter(Boolean).map(clean).filter((token) => token !== '' && !URL.test(token) && !NEVER.test(token)).flatMap((token) => {
    const found = WITH_LINE.exec(token);
    if (found && (looksLikePath(found[1]) || files.has(found[1]))) return [{ path: found[1], number: found[2] }];
    return !token.includes(':') && looksLikePath(token) ? [{ path: token }] : [];
  });
}

const GLOB_PARTS = { '**/': '(?:.*/)?', '**': '.*', '*': '[^/]*', '?': '[^/]' };
const globRegex = (glob) => new RegExp(`^${glob.replace(/\*\*\/|\*\*|\*|\?|[.+^${}()|[\]\\]/g, (part) => GLOB_PARTS[part] ?? `\\${part}`)}$`);

function existsIn(path, files) {
  if (/[*?]/.test(path)) return [...files].some((file) => globRegex(path).test(file));
  return files.has(path) || [...files].some((file) => file.startsWith(`${path}/`));
}

function lineProblems(line, number, { root, files, folders, seen }) {
  const problems = [];
  for (const { path, number: at } of candidatesOf(line, files)) {
    const key = at ? `${path}:${at}` : path;
    if (seen.has(key)) continue;
    seen.add(key);
    const missing = !existsIn(path, files) && path.includes('/') && folders.has(path.split('/')[0]);
    const error = at ? checkEvidence(root, files, key).error : missing && `"${path}" does not exist in this repo`;
    if (error) problems.push(`line ${number}: ${error}`);
  }
  return problems;
}

/** Problems of the paths in `text`, one per path, each with the line of the text that it is on. */
export function pathProblems(text, { root, tracked }) {
  const ctx = { root, files: new Set(tracked), folders: new Set(tracked.filter((file) => file.includes('/')).map((file) => file.split('/')[0])), seen: new Set() };
  let fenced = false;
  return text.split('\n').flatMap((line, index) => {
    const fence = line.trim().startsWith('```');
    if (fence) fenced = !fenced;
    return fence || fenced ? [] : lineProblems(line, index + 1, ctx);
  });
}
