import { describe, it, expect } from 'vitest';
import { ROLES } from '../../loop/lib/brief.mjs';
import { OUTCOMES, answerShape, checkOutcome } from '../../loop/lib/outcome.mjs';

const exampleLines = (role) => answerShape(role).split('\n').filter((line) => line.startsWith('- '));
const jsonOf = (line) => JSON.parse(line.slice(line.indexOf('{"outcome"')));

describe('the shape to answer in', () => {
  it.each(ROLES)('has one example for each of the four outcomes, and each is valid JSON that a %s would be accepted with', (role) => {
    const lines = exampleLines(role);
    expect(lines.map((line) => jsonOf(line).outcome)).toEqual(OUTCOMES);
    for (const line of lines) expect(checkOutcome(jsonOf(line), role).problems, line).toEqual([]);
  });

  it.each([
    ['planner', ['"spec"', '"paths"']],
    ['coder', ['"commits"']],
    ['reviewer', ['"verdict"', '"findings"', '"criteria"', '"met"']],
    ['investigator', ['"cause"', '"reproduced"', '"ruledOut"']],
  ])('has the fields of a %s and not those of another role', (role, fields) => {
    const done = exampleLines(role)[0];
    for (const field of fields) expect(done).toContain(field);
    const others = ['"spec"', '"commits"', '"verdict"', '"cause"'].filter((field) => !fields.includes(field));
    for (const field of others) expect(done).not.toContain(field);
  });

  it.each(ROLES)('says how to answer, what evidence is, what notChecked is, for a %s', (role) => {
    const text = answerShape(role);
    expect(text).toContain('End with one block fenced as ```json, and no other json block.');
    expect(text).toContain('evidence is each command you ran and what it showed, at least one.');
    expect(text).toContain('notChecked says what you did not check');
  });

  it('tells a reviewer how a verdict is read, and nobody else', () => {
    expect(answerShape('reviewer')).toContain('"approved" needs every one met');
    for (const role of ['planner', 'coder', 'investigator']) expect(answerShape(role)).not.toContain('"approved"');
  });

  it('tells a reviewer that each criterion of the brief gets one entry, and that one that is not in the brief gets none', () => {
    expect(answerShape('reviewer')).toContain('Every criterion of the brief gets an entry, once each, and none that is not in the brief.');
  });
});
