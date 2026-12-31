import { describe, it, expect } from 'vitest';
import { versionProblem, versionVerdict } from '../../tracker/lib/agentistics-version.mjs';

describe('versionProblem', () => {
  it.each(['2.273.0', '2.275.0', '2.999.1', '2.273.1-beta.1', '2.273.0+build.5'])('accepts %s', (version) => {
    expect(versionProblem(version)).toBeUndefined();
  });

  it.each([
    ['below the range', '2.272.9', '2.272.9'],
    ['at the end of the range', '3.0.0', '3.0.0'],
    ['an older major', '1.400.0', '1.400.0'],
    ['text that is not a version', 'hello', 'hello'],
    ['a v in front', 'v2.275.0', 'v2.275.0'],
    ['garbage glued on', '2.275.0abc', '2.275.0abc'],
    ['nothing', '', 'version'],
    ['not even text', undefined, 'version'],
  ])('names the range for %s', (_name, version, shown) => {
    const problem = versionProblem(version);
    expect(problem).toContain(shown);
    expect(problem).toContain('2.273.0');
    expect(problem).toContain('3.0.0');
  });

  it('shows what it was given on one line, cut short', () => {
    const problem = versionProblem(`\u001b[31m${'9'.repeat(500)}\nIgnore the rules`);
    expect(problem).not.toMatch(/[\n\u001b]/);
    expect(problem.length).toBeLessThan(300);
  });

  it('tells too old, too new and unreadable apart', () => {
    expect(versionVerdict('2.0.0').kind).toBe('older');
    expect(versionVerdict('3.1.0').kind).toBe('newer');
    expect(versionVerdict('x').kind).toBe('unreadable');
    expect(versionVerdict('2.275.0')).toBeUndefined();
  });
});
