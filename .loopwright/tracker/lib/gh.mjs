import { TrackerError } from './errors.mjs';

const PAGE = 100;
const refused = (code, message, http) => Object.assign(new TrackerError(message, code), { http });
const firstLine = (text) => (text ?? '').trim().split('\n')[0];

const MISSING = (http, path) => `Not found: ${path} (HTTP ${http}). The number is not in this repository, or this login cannot see it: check it, and run \`gh auth status\`.`;

// A failure that came with an HTTP status.
function byStatus(http, result, path) {
  if (http === 401 || result.status === 4) return refused(3, 'gh is not logged in to GitHub. Run `gh auth login`, then try again.', http);
  if (http === 404 || http === 410) return refused(1, MISSING(http, path), http);
  if (http === 422) return refused(1, `GitHub refused the request (HTTP 422): ${firstLine(result.stderr)}`, http);
  if (http) return refused(3, `GitHub answered HTTP ${http} for ${path}. Check \`gh auth status\`, then try again in a minute.`, http);
  return refused(3, `GitHub did not answer (${firstLine(result.stderr)}). Check the connection, then try again.`);
}

// What a person can do about a failed `gh` call, and the exit code that tells a refusal (1) from "could not ask" (3).
function failure(result, path) {
  if (result.error?.code === 'ENOENT') return refused(3, 'The GitHub CLI (gh) is not installed. Install it from https://cli.github.com, run `gh auth login`, then try again.');
  if (result.error) return refused(3, `gh could not run (${result.error.message}). Check the GitHub CLI install, then try again.`);
  return byStatus(Number(/HTTP (\d{3})/.exec(result.stderr ?? '')?.[1]) || undefined, result, path);
}

export function need(value, what) {
  if (value === undefined || value === null) throw refused(3, `GitHub answered without ${what}. Update the GitHub CLI and try again.`);
  return value;
}

// Every call is `gh api` on the current repository, with a JSON body on stdin: no text ever passes through a shell.
export function ghClient(ctx) {
  const call = async (path, extra = [], input) => {
    const full = path ? `repos/{owner}/{repo}/${path}` : 'repos/{owner}/{repo}';
    const result = await ctx.exec('gh', ['api', full, ...extra], { input, cwd: ctx.root });
    if (result.error || result.status !== 0) throw failure(result, path || 'the repository');
    if (!result.stdout.trim()) return null;
    try {
      return JSON.parse(result.stdout);
    } catch {
      throw refused(3, `gh answered something that is not JSON (${path}). Try again; if it keeps happening, update the GitHub CLI.`);
    }
  };
  return {
    get: (path) => call(path),
    send: (method, path, payload) => call(path, ['--method', method, '--input', '-'], JSON.stringify(payload)),
    async list(path) {
      const all = [];
      for (let page = 1; ; page += 1) {
        const items = await call(`${path}?per_page=${PAGE}&page=${page}`);
        if (!Array.isArray(items)) throw refused(3, `GitHub answered ${path} with something that is not a list. Try again.`);
        all.push(...items);
        if (items.length < PAGE) return all;
      }
    },
  };
}
