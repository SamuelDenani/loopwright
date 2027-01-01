/** The skills say that every line that `trailer` prints goes in the PR body, and the code prints those lines (A1). */
import { describe, it, expect } from 'vitest';
import { AGENTS, SKILLS, flat } from './skills-support.mjs';
import { boardCtx, rfcWithTasks } from './tracker/board-ctx.mjs';
import { repoRoutes } from './tracker/fake-repo.mjs';

const FILES = [...SKILLS, ...AGENTS];
const SINGULAR = /the line (of|that) `trailer`|the line that\s+`?trailer/;

describe('what trailer prints', () => {
  it.each(['execute-issue', 'babysit-pr'])('/%s says every line that `trailer` prints', (name) => {
    const text = flat(`.claude/skills/${name}/SKILL.md`);
    expect(text).toMatch(/every line that `[^`]*trailer[^`]*`[^.]*?prints/);
    expect(text).not.toMatch(SINGULAR);
  });

  it.each(FILES)('%s does not call it one line', (file) => {
    expect(flat(file)).not.toMatch(SINGULAR);
  });

  it('prints two lines, the second the trailer of the task, as the skills say', async () => {
    const board = await boardCtx({ tracker: 'integration: agentistics', repo: repoRoutes() });
    const { tasks } = await rfcWithTasks(board, 'One');
    const lines = (await board.run('trailer', tasks[0], '--base', 'main')).out.split('\n');
    expect(lines).toHaveLength(2);
    expect(lines[1]).toMatch(/^Loopwright-Task: agentask:/);
  });
});
