/**
 * /onboard is text that drives the loop CLI. That every call it makes names a
 * command and flags that exist is held for all skills in skills-cli.test.mjs;
 * here is what is its own: it starts from `status`, its two agents cannot
 * write, and the skills that need a map ask for it first.
 */
import { describe, it, expect } from 'vitest';
import { callsIn, flat, read } from './skills-support.mjs';

const SKILL = '.claude/skills/onboard/SKILL.md';
const [MAPPER, WRITER] = ['area-mapper', 'persona-writer'].map((name) => `.claude/agents/${name}.md`);

const front = (path) => Object.fromEntries(read(path).split('---')[1].trim().split('\n').map((line) => line.split(/:\s*/, 2)));

describe('the commands of /onboard', () => {
  const calls = callsIn(read(SKILL));

  it('name every subcommand of the interview and the phases', () => {
    expect(calls.length).toBeGreaterThan(8);
    expect(calls.filter(({ command }) => command === 'onboard').map(({ sub }) => sub)).toEqual(expect.arrayContaining(['status', 'start', 'answer', 'map', 'personas', 'check']));
  });

  it('start from `status --json`, which is the whole of resuming', () => {
    expect(calls[0].words.join(' ')).toBe('onboard status --json');
    expect(flat(SKILL)).toMatch(/does the phase that `next` names/);
  });
});

describe('the way /onboard goes', () => {
  const text = flat(SKILL);

  it('is on a branch of its own cut from the default branch that it reads, one commit per phase, one PR at the end', () => {
    expect(text).toMatch(/chore\/onboarding/);
    expect(text).toMatch(/defaultBranchRef/);
    expect(text).toMatch(/one commit per phase/i);
    expect(text).toMatch(/dirty tree is a stop/i);
    expect(text).toMatch(/gh pr create/);
  });

  it('never writes a file of onboarding by hand, nor the gate', () => {
    expect(text).toMatch(/never edits `map\.yml`, `onboarding\.yml` or a persona/);
    expect(text).toMatch(/never writes to `\.loopwright\/config\.json`, the baseline/);
  });

  it('asks one question at a time, with the proposed answer and where it came from, and saves before it asks the next', () => {
    expect(text).toMatch(/one question at a time/i);
    expect(text).toMatch(/proposed answer.*where it came from/i);
    expect(text).toMatch(/saves each answer before it asks the next/i);
  });

  it('shows a red test with its last lines, and takes the reason from the person only', () => {
    expect(text).toMatch(/last lines/);
    expect(text).toMatch(/never invents a reason/);
  });
});

describe('refresh and add in /onboard', () => {
  const text = flat(SKILL);
  const calls = callsIn(read(SKILL)).map(({ words }) => words.slice(0, 2).join(' '));

  it('show what is stale first, then refresh or add, and go on by the same status as the first run', () => {
    expect(calls).toEqual(expect.arrayContaining(['audit', 'onboard refresh', 'onboard add']));
    expect(text).toMatch(/audit.*writes nothing/);
    expect(text).toMatch(/Then sections 2 to 8/);
  });

  it('give the mapper of a refresh the old report and the lines that the audit printed for the area', () => {
    expect(text).toMatch(/mapper of a refresh also gets the old report of the area.*lines that `audit` printed for it/);
  });

  it('scan the other areas after an add, and take from them only relations to the new one', () => {
    expect(text).toMatch(/onboard map --links <new> --input -/);
    expect(text).toMatch(/only relations to the new area/i);
  });

  it('send a complete repo to section 9 when the person asked for it, and put refresh and add in two blocks', () => {
    expect(text).toMatch(/Exit 0 and the person asked for a refresh or an add.*section 9/);
    expect(read(SKILL)).toMatch(/```bash\nnode \.loopwright\/loop\/cli\.mjs onboard refresh <area>\n```\n\n```bash\nnode \.loopwright\/loop\/cli\.mjs onboard add/);
    expect(text).toMatch(/An add also asks for `rest` again/);
  });

  it('name the scan by its next action, hand the mapper the relations of the area, and say the shape to send back', () => {
    expect(text).toMatch(/`next\.action` `links` and lists `next\.scans`/);
    expect(text).toMatch(/relations that `map\.yml` already holds for it/);
    expect(text).toMatch(/not the full report of `area-mapper\.md`/);
    expect(read(SKILL)).toMatch(/\{ "area": "<other area>", "relations": \[ \{ "to": "<new>", "type": .*"evidence": "<path:line>" \} \] \}/);
  });

  it('end in one PR that the person merges, and keep the persona that a person changed', () => {
    expect(text).toMatch(/one PR, as in section 8/i);
    expect(text).toMatch(/a persona that the person changed is kept/i);
  });
});

describe('the PR body that /onboard asks for', () => {
  it.each(['Areas', 'Who is who', 'Rules and their evidence', 'Red today', 'Nobody checked', 'Read the personas'])('has the part %s', (part) => {
    expect(flat(SKILL)).toContain(part);
  });
});

describe.each([MAPPER, WRITER])('%s', (path) => {
  it('cannot write: its tools are read-only, and the file says so', () => {
    expect(front(path).tools).toBe('Read, Grep, Glob');
    expect(read(path)).toMatch(/read-only/i);
  });

  it('lets the method win, and never opens or ends another agent', () => {
    expect(flat(path)).toMatch(/never opens? or ends? another agent/i);
  });

  it('comes back with one JSON object', () => {
    expect(flat(path)).toMatch(/one JSON object/);
  });
});

describe('the two agents', () => {
  it('map on sonnet and write on opus', () => {
    expect(read(MAPPER)).toMatch(/^model: sonnet$/m);
    expect(read(WRITER)).toMatch(/^model: opus$/m);
  });

  it('tell the mapper how a test command runs, and the writer what it may not cite', () => {
    expect(flat(MAPPER)).toContain('`test.run` and `test.needs` run in a shell from the root of the repo, so a test that lives in a folder is `cd <folder> && <command>`');
    expect(flat(WRITER)).toMatch(/No path outside the repo can be cited .* nor a file that git ignores/);
  });

  it('the writer of a reviewer does not open the builder persona, and takes the example as another repo', () => {
    expect(flat(WRITER)).toMatch(/never open the builder persona/i);
    expect(flat(WRITER)).toMatch(/another repo/);
  });
});

describe('the guard of /grill-rfc and /execute-issue', () => {
  it.each(['grill-rfc', 'execute-issue'])('%s asks `loop onboard status` before anything else, and starts /onboard when it is not complete', (name) => {
    const text = read(`.claude/skills/${name}/SKILL.md`);
    const guard = text.indexOf('onboard status');
    expect(guard).toBeGreaterThan(-1);
    expect(guard).toBeLessThan(text.indexOf('## 1.'));
    const section = text.slice(text.indexOf('## 0.'), text.indexOf('## 1.')).replace(/\s+/g, ' ');
    expect(section).toMatch(/exits? 1.*\/onboard/i);
    expect(text.slice(0, text.indexOf('## 1.')).replace(/\s+/g, ' ')).toMatch(/(exits? 2|\b2 \(could not run).*stop/i);
  });

  it('is not asked of /babysit-pr', () => {
    expect(read('.claude/skills/babysit-pr/SKILL.md')).not.toContain('onboard');
  });
});
