import { describe, it, expect } from 'vitest';
import { safe } from '../../tracker/lib/safe.mjs';

describe('safe', () => {
  it.each([
    ['plain text', 'hello', 'hello'],
    ['a newline and an escape', 'a\nb\u001b[0m', 'a?b?[0m'],
    ['an accent', 'caf\u00e9', 'caf?'],
    ['undefined', undefined, 'undefined'],
    ['a number', 42, '42'],
    ['an object', { a: 1 }, '{"a":1}'],
    ['an object that cannot be a string', Object.create(null), '{}'],
  ])('shows %s on one line', (_name, value, shown) => {
    expect(safe(value)).toBe(shown);
  });

  it('cuts at 40 by default, or at the length it is given', () => {
    expect(safe('x'.repeat(100))).toHaveLength(40);
    expect(safe('x'.repeat(200), 120)).toHaveLength(120);
  });
});
