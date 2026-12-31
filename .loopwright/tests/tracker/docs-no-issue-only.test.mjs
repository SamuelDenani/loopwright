/**
 * An RFC or a task may live on a board, so no page that this repo ships says that it can only be a GitHub issue.
 * Searching is not reading: the pages were also read whole. This holds what the search found from coming back.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '../../..');
const SHIPPED = [
  'README.md', 'CLAUDE.md', 'docs/loopwright/principles.md', 'docs/loopwright/loop-harness.md', 'docs/loopwright/tracker.md',
  '.loopwright/claude-md-section.md', '.loopwright/claude-md-section.no-gate.md', '.claude/agents/planner.md', '.claude/agents/reviewer.md',
];
// A line that names an RFC or a task as an issue, and says nothing of GitHub, claims that it can only be one. The GraphQL names of GitHub's fields are never right here.
const NAMES_AS_ISSUE = /RFC[- ]issue|RFC-driven issue|task issue|task sub-issue|an issue and a PR|native parent/i;
const GRAPHQL = /subIssues|addBlockedBy/;
const claimsIssueOnly = (line) => GRAPHQL.test(line) || (NAMES_AS_ISSUE.test(line) && !/GitHub/.test(line));

describe('the search for "only an issue"', () => {
  it.each([
    'RFC issue (label: rfc)',
    'how work flows from an RFC issue to a merged PR',
    'a task issue number',
    'native parent and blocked-by edges',
    '(GraphQL: `addSubIssue`, `addBlockedBy`)',
  ])('flags "%s"', (line) => expect(claimsIssueOnly(line)).toBe(true));

  it.each([
    'On GitHub, the RFC issue is the issue with the label rfc.',
    'GitHub issues are the default, and the task issue number is the ref.',
    'An RFC lives in the tracker, and a task is a piece of it.',
  ])('lets "%s" through', (line) => expect(claimsIssueOnly(line)).toBe(false));
});

describe('what this repo ships', () => {
  it.each(SHIPPED)('%s never says that an RFC or a task is only an issue', (file) => {
    const found = readFileSync(join(ROOT, file), 'utf8').split('\n').filter(claimsIssueOnly);
    expect(found).toEqual([]);
  });

  it('describes the package without saying issues', () => {
    expect(claimsIssueOnly(JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).description)).toBe(false);
  });

  it('keeps the section of CLAUDE.md the same as the one the installer writes', () => {
    const section = readFileSync(join(ROOT, '.loopwright/claude-md-section.md'), 'utf8').trim();
    expect(readFileSync(join(ROOT, 'CLAUDE.md'), 'utf8')).toContain(section);
  });

  it('link to the tracker page from the principles, the harness page and the README, which do not repeat it', () => {
    const linked = ['docs/loopwright/principles.md', 'docs/loopwright/loop-harness.md', 'README.md'];
    expect(linked.filter((file) => !readFileSync(join(ROOT, file), 'utf8').includes('docs/loopwright/tracker.md'))).toEqual([]);
  });
});
