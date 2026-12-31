// A `gh` that answers from a table of recorded answers, and fails the test on a call it does not know.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { makeCtx } from './ctx.mjs';

export const ok = (value) => ({ status: 0, stdout: JSON.stringify(value), stderr: '' });
export const bad = (stderr, status = 1) => ({ status, stdout: '', stderr });
export const absent = () => ({ status: null, stdout: '', stderr: '', error: Object.assign(new Error('spawn gh ENOENT'), { code: 'ENOENT' }) });

// `routes` maps "METHOD path" (without the repos/{owner}/{repo}/ prefix) to a result, or to a function (body) => result.
export function ghCtx(routes, options) {
  const calls = [];
  const exec = (file, args, { input, cwd } = {}) => {
    const method = args.includes('--method') ? args[args.indexOf('--method') + 1] : 'GET';
    const path = args[1].replace('repos/{owner}/{repo}', '').replace(/^\//, '') || 'repo';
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
