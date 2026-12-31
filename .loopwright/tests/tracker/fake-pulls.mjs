// The pull requests of a repository as `gh` answers them, for the tests of reconcile: the list, and the single PR that finish reads.
import { ghCtx, ok } from './fake-gh.mjs';

export const LIST = 'pulls?state=all&sort=updated&direction=desc&per_page=100&page=';

export const prOf = (number, { merged = false, open = false, body = '', base = 'main', updated = '2026-01-02T00:00:00Z', fork = false } = {}) => ({
  number, state: open ? 'open' : 'closed', merged_at: merged ? updated : null, updated_at: updated, body, html_url: `https://github.com/o/r/pull/${number}`,
  base: { ref: base, repo: { full_name: 'o/r' } }, head: { repo: fork === 'gone' ? null : { full_name: fork ? 'someone/r' : 'o/r' } },
});

// `GET pulls/N` for each one, which is what finish reads, and the first page of the list.
export function pullRoutes(pulls) {
  const single = pulls.map((pull) => [`GET pulls/${pull.number}`, ok({ number: pull.number, merged: Boolean(pull.merged_at), base: pull.base, html_url: pull.html_url, body: pull.body })]);
  return { [`GET ${LIST}1`]: ok(pulls), ...Object.fromEntries(single) };
}

// `gh` for a board context: the pulls of the test, and the default branch. Answers the calls that were made, for the assertions.
export function serve(board, pulls, extra = {}) {
  const { ctx, calls } = ghCtx({ 'GET repo': ok({ full_name: 'o/r', default_branch: 'main' }), ...pullRoutes(pulls), ...extra });
  const real = board.ctx.exec;
  board.ctx.exec = (file, args, options) => (file === 'gh' ? ctx.exec(file, args, options) : real(file, args, options));
  return calls;
}
