// A stateful fake of the repository that `gh` talks to: issues, sub-issue links, and the faults a run can meet.
// It is a routes table for `ghCtx`: a Proxy, so that a path with a query string is served too.
import { ok, bad } from './fake-gh.mjs';
import { pullRoutes } from './fake-pulls.mjs';

const HOME = 'https://api.github.com/repos/o/r';
const DEFAULT_NOW = () => new Date('2026-01-01T00:00:00Z');

const finder = (state) => (number) => state.issues.find((issue) => issue.number === Number(number));

const adder = (state, now) => ({ title = '', body = '', labels = [], author_association = 'OWNER', updated_at, pull_request } = {}) => {
  const number = state.issues.length + 1;
  const issue = {
    number, id: 1000 + number, title, body, state: 'open', state_reason: null, repository_url: HOME, html_url: `https://github.com/o/r/issues/${number}`,
    labels: labels.map((name) => ({ name })), author_association, parent_issue_url: null,
    updated_at: updated_at ?? now().toISOString(), ...(pull_request ? { pull_request } : {}),
  };
  state.issues.push(issue);
  return issue;
};

// A write: a fault that is due answers bad; otherwise it is done, and when it is the n-th one the answer is lost.
const writer = (state) => (name, act) => (body) => {
  if (state.failing.delete(name)) return bad('HTTP 502', 1);
  const result = act(body);
  state.writes += 1;
  if (state.writes === state.lostAt) throw new Error('lost');
  return result;
};

const listing = (state, query) => {
  const params = new URLSearchParams(query);
  const label = params.get('labels');
  const since = params.get('since');
  const size = Number(params.get('per_page') ?? 30);
  const page = Number(params.get('page') ?? 1);
  const matching = state.issues.filter((issue) => !issue.removed && (!label || issue.labels.some((l) => l.name === label))
    && (!since || Date.parse(issue.updated_at) >= Date.parse(since)));
  return ok(matching.slice((page - 1) * size, page * size));
};

const issueRoute = ({ state, find, write }, key, method, path) => {
  if (method === 'GET' && path.startsWith('issues?')) return () => listing(state, path.slice('issues?'.length));
  const single = /^issues\/(\d+)$/.exec(path);
  if (method === 'GET' && single) return () => (find(single[1]) && !find(single[1]).removed ? ok(find(single[1])) : bad('HTTP 404', 1));
  if (method === 'PATCH' && single) {
    return write(key, ({ state: next, state_reason }) => {
      const found = find(single[1]);
      if (!found || found.removed) return bad('HTTP 404', 1);
      Object.assign(found, { state: next, state_reason });
      return ok(found);
    });
  }
  return undefined;
};

const commentRoute = ({ state, find, write }, key, method, path) => {
  const remarks = /^issues\/(\d+)\/comments(\?.*)?$/.exec(path);
  if (method === 'GET' && remarks) return () => ok(state.comments.filter((c) => c.issue === Number(remarks[1])).map(({ id, body, author_association }) => ({ id, body, author_association })));
  if (method === 'POST' && remarks) {
    return write(key, ({ body }) => {
      if (!find(remarks[1])) return bad('HTTP 404', 1);
      const comment = { id: 5000 + state.comments.length, issue: Number(remarks[1]), body, author_association: 'OWNER' };
      state.comments.push(comment);
      return ok({ id: comment.id, body, author_association: comment.author_association });
    });
  }
  return undefined;
};

const subRoute = ({ state, find, write }, key, method, path) => {
  const sub = /^issues\/(\d+)\/sub_issues$/.exec(path);
  if (method !== 'POST' || !sub) return undefined;
  return write(key, ({ sub_issue_id }) => {
    const child = state.issues.find((issue) => issue.id === sub_issue_id);
    if (!child || !find(sub[1])) return bad('HTTP 404', 1);
    if (state.links.some((link) => link.child === child.number)) return bad('HTTP 422', 1);
    state.links.push({ parent: Number(sub[1]), child: child.number });
    child.parent_issue_url = `https://api.github.com/repos/o/r/issues/${sub[1]}`;
    return ok(child);
  });
};

export function repoRoutes({ issuesOn = true, now = DEFAULT_NOW, pulls = [], more = {} } = {}) {
  const state = { issuesOn, issues: [], links: [], comments: [], failing: new Set(), lostAt: null, writes: 0 };
  const find = finder(state);
  const add = adder(state, now);
  const write = writer(state);
  const parts = { state, find, write };

  const answers = {
    'GET repo': () => ok({ full_name: 'o/r', default_branch: 'main', has_issues: state.issuesOn }),
    'POST issues': write('POST issues', ({ title, body, labels }) => ok(add({ title, body, labels }))),
    ...pullRoutes(pulls),
    ...more,
  };
  const dynamic = (key) => {
    const [method, path] = [key.slice(0, key.indexOf(' ')), key.slice(key.indexOf(' ') + 1)];
    return issueRoute(parts, key, method, path) ?? commentRoute(parts, key, method, path) ?? subRoute(parts, key, method, path);
  };

  const extras = {
    issues: state.issues,
    links: state.links,
    seed: add,
    issuesOff: () => { state.issuesOn = false; },
    failOn: (name) => { state.failing.add(name); },
    lostAfter: (n) => { state.lostAt = n; },
    close: (n, reason = 'completed') => { Object.assign(find(n), { state: 'closed', state_reason: reason }); },
    reopen: (n) => { Object.assign(find(n), { state: 'open', state_reason: 'reopened' }); },
    remove: (n) => { find(n).removed = true; },
    move: (n) => { find(n).repository_url = 'https://api.github.com/repos/x/y'; },
    comments: (n) => state.comments.filter((c) => c.issue === Number(n)),
  };
  return new Proxy(extras, {
    get: (target, key) => (typeof key === 'string' && key in target ? target[key] : typeof key === 'string' ? answers[key] ?? dynamic(key) : undefined),
  });
}
