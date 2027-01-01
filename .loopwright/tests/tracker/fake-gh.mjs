// A `gh` that answers from a table of recorded answers, and fails the test on a call it does not know.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { makeCtx } from './ctx.mjs';
import { gitExec } from './fake-git.mjs';

export const ok = (value) => ({ status: 0, stdout: JSON.stringify(value), stderr: '' });
export const bad = (stderr, status = 1) => ({ status, stdout: '', stderr });
export const absent = () => ({ status: null, stdout: '', stderr: '', error: Object.assign(new Error('spawn gh ENOENT'), { code: 'ENOENT' }) });

// `routes` maps "METHOD path" (without the repos/o/r/ prefix) to a result, or to a function (body) => result.
// `git` answers from `remotes` and `config` (see fake-git.mjs); a `gh api` path outside repos/o/r needs a route under its full path, or fails the test.
export function ghCtx(routes, { remotes, config, ...options } = {}) {
  const calls = [];
  const git = gitExec({ remotes, config });
  const exec = (file, args, { input, cwd } = {}) => {
    if (file === 'git') return git(file, args);
    const method = args.includes('--method') ? args[args.indexOf('--method') + 1] : 'GET';
    const inside = /^repos\/o\/r(\/|$)/.test(args[1]);
    // Another repository is answered by its full path, so a call that leaves origin needs a route of its own.
    if (!inside && routes[`${method} ${args[1]}`] === undefined) throw new Error(`gh call outside repos/o/r/: ${args[1]}`);
    const path = inside ? args[1].replace('repos/o/r', '').replace(/^\//, '') || 'repo' : args[1];
    const body = input === undefined ? undefined : JSON.parse(input);
    calls.push({ file, args, method, path, body, cwd });
    const answer = routes[`${method} ${path}`];
    if (answer === undefined) throw new Error(`unexpected gh call: ${method} ${path}`);
    return typeof answer === 'function' ? answer(body) : answer;
  };
  const ctx = { ...makeCtx(options), exec };
  return { ctx, calls, writes: () => calls.filter((call) => call.method !== 'GET') };
}

export const issue = (number, extra = {}) => ({
  number, id: 1000 + number, title: `Issue ${number}`, body: `Body ${number}`, state: 'open', state_reason: null,
  html_url: `https://github.com/o/r/issues/${number}`, labels: [], repository_url: 'https://api.github.com/repos/o/r',
  parent_issue_url: null, issue_dependencies_summary: { total_blocked_by: 0 }, ...extra,
});

// A file for --body-file, inside the context's own root.
export function bodyFile(ctx, text, name = 'body.md') {
  const path = join(ctx.root, name);
  writeFileSync(path, text);
  return path;
}
