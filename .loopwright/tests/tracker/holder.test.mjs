import { describe, it, expect } from 'vitest';
import { holderOf } from '../../tracker/lib/holder.mjs';

describe('the name of the holder of a lease', () => {
  it('is the repository and eight hex digits, the same for the same computer and clone', () => {
    const name = holderOf('o/r', 'machine-a', '/code/r/.git');
    expect(name).toMatch(/^loopwright o\/r [0-9a-f]{8}$/);
    expect(holderOf('o/r', 'machine-a', '/code/r/.git')).toBe(name);
  });

  it('differs for another computer and for another clone', () => {
    const name = holderOf('o/r', 'machine-a', '/code/r/.git');
    expect(holderOf('o/r', 'machine-b', '/code/r/.git')).not.toBe(name);
    expect(holderOf('o/r', 'machine-a', '/other/r/.git')).not.toBe(name);
  });

  it('is never a name that speaks for the owner or the engine', () => {
    expect(holderOf('o/r', 'machine-a', '/x')).not.toMatch(/^(owner|you|dono|flow:)/i);
  });
});
