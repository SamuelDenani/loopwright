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
// An RFC or a task named as an issue, and the GraphQL names of GitHub's sub-issue fields that the tracker no longer uses.
const ISSUE_ONLY = /RFC[- ]issue|RFC-driven issue|task issue|task sub-issue|an issue and a PR|native parent|subIssues|addBlockedBy/i;

describe('what this repo ships', () => {
  it.each(SHIPPED)('%s never says that an RFC or a task is only an issue', (file) => {
    const found = readFileSync(join(ROOT, file), 'utf8').split('\n').filter((line) => ISSUE_ONLY.test(line));
    expect(found).toEqual([]);
  });

  it('describes the package without saying issues', () => {
    expect(JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).description).not.toMatch(ISSUE_ONLY);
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
