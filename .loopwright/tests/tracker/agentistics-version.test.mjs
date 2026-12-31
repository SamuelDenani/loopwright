import { describe, it, expect } from 'vitest';
import { versionProblem } from '../../tracker/lib/agentistics-version.mjs';

describe('versionProblem', () => {
  it.each([
    ['the lowest supported', 'agentop v2.273.0\n'],
    ['the one that was read', 'agentop v2.275.0\n'],
    ['a later line after the first', 'agentop v2.999.1\nupdate available\n'],
  ])('accepts %s', (_name, text) => {
    expect(versionProblem(text)).toBeUndefined();
  });

  it.each([
    ['below the range', 'agentop v2.272.9\n', '2.272.9'],
    ['at the end of the range', 'agentop v3.0.0\n', '3.0.0'],
    ['an older major', 'agentop v1.400.0\n', '1.400.0'],
    ['text that is not a version', 'hello\n', 'hello'],
    ['nothing', '', 'agentop --version'],
  ])('names the range for %s', (_name, text, shown) => {
    const problem = versionProblem(text);
    expect(problem).toContain(shown);
    expect(problem).toContain('2.273.0');
    expect(problem).toContain('3.0.0');
  });
});
