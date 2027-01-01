/** GitHub evaluates the switch, so what can be checked here is that it is there and named the same everywhere. */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const read = (path) => readFileSync(resolve(import.meta.dirname, '../..', path), 'utf8');

describe('the Claude review in CI', () => {
  it('runs only when the repository variable turns it on', () => {
    const conditions = read('.github/workflows/claude-code-review.yml').match(/^ {4}if: .*$/gm);
    expect(conditions).toEqual(["    if: ${{ vars.CLAUDE_REVIEW == 'on' && !github.event.pull_request.draft }}"]);
  });

  it.each([
    ['setup.sh', 'gh variable set CLAUDE_REVIEW --repo ${REPO} --body on'],
    ['README.md', 'gh variable set CLAUDE_REVIEW --repo <owner>/<repo> --body on'],
    ['docs/loopwright/loop-harness.md', 'gh variable set CLAUDE_REVIEW --repo <owner>/<repo> --body on'],
  ])('is turned on with a command that names the repository in %s', (path, command) => {
    expect(read(path)).toContain(command);
  });
});
