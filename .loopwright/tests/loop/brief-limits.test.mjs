import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { MODELS, ROLES, checkBrief } from '../../loop/lib/brief.mjs';
import { MAP, TRACKED, briefOf, problemsOf } from './brief-support.mjs';

const check = (input) => checkBrief(input, { map: MAP, tracked: TRACKED });
const AGENTS = resolve(import.meta.dirname, '../../../.claude/agents');

describe('off limits', () => {
  it.each([
    ['a path inside it', 'src/generated/api.ts'],
    ['a folder that holds it', 'src/**'],
    ['a folder inside it', 'src/generated/models/**'],
  ])('refuses %s, and says why it is off limits', (_, path) => {
    const [problem] = problemsOf(check(briefOf('coder', { paths: [path] })));
    expect(problem).toContain('off limits');
    expect(problem).toContain('generated from the API schema');
  });

  it('refuses it for a planner and an investigator too, and lets a reviewer read it', () => {
    for (const role of ['planner', 'investigator']) expect(problemsOf(check(briefOf(role, { paths: ['src/generated/**'] })))).toHaveLength(1);
    expect(check(briefOf('reviewer', { paths: ['src/generated/**'] })).problems).toEqual([]);
  });
});

describe('a model other than the role default', () => {
  it('is refused with no reason, and allowed with one', () => {
    expect(problemsOf(check(briefOf('coder', { model: 'opus' })))).toEqual([expect.stringMatching(/opus is not the model of a coder, which is sonnet.*modelReason/)]);
    expect(check(briefOf('coder', { model: 'opus', modelReason: 'It is a hard step.' }))).toMatchObject({ problems: [], model: 'opus' });
  });

  it('needs no reason when it is the default', () => {
    expect(check(briefOf('coder', { model: 'sonnet' })).model).toBe('sonnet');
  });
});

describe('the model of each role', () => {
  const file = (role) => join(AGENTS, `${role}.md`);
  const present = ROLES.filter((role) => existsSync(file(role)));

  it.each(present)('is the model: line of the shipped %s', (role) => {
    expect(readFileSync(file(role), 'utf8')).toMatch(new RegExp(`^model: ${MODELS[role]}\\s*$`, 'm'));
  });

  it('is checked for every role whose agent is shipped, which is all but the investigator until it is', () => {
    expect(ROLES.filter((role) => !present.includes(role)).filter((role) => role !== 'investigator')).toEqual([]);
  });
});
