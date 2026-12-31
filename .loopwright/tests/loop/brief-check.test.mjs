import { describe, it, expect } from 'vitest';
import { MODELS, ROLES, checkBrief, personaRole } from '../../loop/lib/brief.mjs';
import { MAP, TRACKED, briefOf, problemsOf, without } from './brief-support.mjs';

const check = (input, tracked = TRACKED) => checkBrief(input, { map: MAP, tracked });
const COMMON = ['role', 'task', 'title', 'paths', 'criteria', 'outside', 'done'];
const OWN = { reviewer: ['reviews', 'diff', 'scope'], investigator: ['symptom'] };

describe('a brief that breaks no rule', () => {
  it.each(ROLES)('is kept for a %s, with the area that leads and the model of the role', (role) => {
    const result = check(briefOf(role));
    expect(result).toMatchObject({ problems: [], area: 'checkout', others: [], model: MODELS[role], brief: { role, readFirst: [] } });
  });

  it('takes the builder persona for a planner, a coder and an investigator, and the reviewer for a reviewer', () => {
    expect(ROLES.map(personaRole)).toEqual(['builder', 'builder', 'reviewer', 'builder']);
  });

  it('may have no outside work, and may name files to read first', () => {
    expect(check(briefOf('coder', { outside: [], readFirst: ['README.md'] }))).toMatchObject({ problems: [], brief: { outside: [], readFirst: ['README.md'] } });
  });
});

describe('a brief with a gap', () => {
  const each = ROLES.flatMap((role) => [...COMMON, ...(OWN[role] ?? [])].map((field) => [role, field]));

  it.each(each)('is refused, naming it, for a %s without %s', (role, field) => {
    const input = briefOf(role);
    delete input[field];
    expect(problemsOf(check(input))).toEqual([expect.stringContaining(`brief.${field}`)]);
  });

  it('names every gap at once', () => {
    const input = briefOf('reviewer');
    for (const field of ['title', 'criteria', 'diff']) delete input[field];
    expect(problemsOf(check(input))).toHaveLength(3);
  });

  it('is refused for a criterion with no check, or an empty one, naming which', () => {
    const bare = without(briefOf('coder').criteria[0], 'check');
    expect(problemsOf(check(briefOf('coder', { criteria: [bare] })))).toEqual(['brief.criteria[0].check is missing']);
    expect(problemsOf(check(briefOf('coder', { criteria: [{ ...bare, check: ' ' }] })))).toEqual([expect.stringContaining('criteria[0].check must be text')]);
  });

  it('is refused for no criterion at all, and for one id used twice', () => {
    expect(problemsOf(check(briefOf('coder', { criteria: [] })))).toEqual([expect.stringContaining('criteria needs at least 1')]);
    const twice = briefOf('coder').criteria[0];
    expect(problemsOf(check(briefOf('coder', { criteria: [twice, twice] })))).toEqual(['brief.criteria: A1 is used twice']);
  });

  it('is refused for a field that it does not have, naming it', () => {
    expect(problemsOf(check(briefOf('coder', { criterias: [] })))).toEqual(['brief: unknown field "criterias"']);
    expect(problemsOf(check(briefOf('planner', { step: { n: 1, of: 1, text: 'x' } })))).toEqual(['brief: unknown field "step"']);
    expect(problemsOf(check(briefOf('reviewer', { fix: 'x' })))).toEqual(['brief: unknown field "fix"']);
  });

  it('is refused for a role that is none, a step that goes past its end, and a brief that is not an object', () => {
    expect(problemsOf(check(briefOf('coder', { role: 'tester' })))).toEqual([`brief.role must be one of ${ROLES.join(', ')}`]);
    expect(problemsOf(check(briefOf('coder', { step: { n: 4, of: 3, text: 'x' } })))).toEqual(['brief.step: n is 4, above of, which is 3']);
    expect(problemsOf(check([]))).toEqual(['the brief must be a JSON object']);
  });

  it('is refused for a file to read first that is not there, and for a path that is not a file or a folder', () => {
    expect(problemsOf(check(briefOf('coder', { readFirst: ['docs/none.md'] })))).toEqual(['brief.readFirst[0]: docs/none.md does not exist in this folder: a brief is made in the worktree of its task']);
    expect(problemsOf(check(briefOf('coder', { paths: ['src/*.ts'] })))[0]).toMatch(/^brief\.paths\[0\]: src\/\*\.ts/);
  });
});

describe('the area that leads', () => {
  const two = ['src/checkout/place.ts', 'src/checkout/totals.ts', 'src/catalog/list.ts'];
  const tie = ['src/checkout/place.ts', 'src/catalog/list.ts'];

  it('is the one that owns most of the paths, and the others are named', () => {
    expect(check(briefOf('coder', { paths: two }))).toMatchObject({ problems: [], area: 'checkout', others: ['catalog'] });
  });

  it('is refused on a tie, naming the tied areas, until the brief names the area', () => {
    expect(problemsOf(check(briefOf('coder', { paths: tie })))).toEqual([expect.stringMatching(/tie between checkout and catalog.*"area"/)]);
    expect(check(briefOf('coder', { paths: tie, area: 'catalog' }))).toMatchObject({ problems: [], area: 'catalog', others: ['checkout'] });
  });

  it('may be named when it is not the main one but owns a path, since the coordinator knows more', () => {
    expect(check(briefOf('coder', { paths: two, area: 'catalog' }))).toMatchObject({ area: 'catalog', others: ['checkout'] });
  });

  it('is refused when the area owns none of the paths, or is none', () => {
    expect(problemsOf(check(briefOf('coder', { paths: two, area: 'rest' })))).toEqual([expect.stringMatching(/rest owns none of the paths.*checkout, catalog/)]);
    expect(problemsOf(check(briefOf('coder', { area: 'nowhere' })))).toEqual([expect.stringMatching(/no area "nowhere".*checkout, catalog, rest/)]);
  });
});
