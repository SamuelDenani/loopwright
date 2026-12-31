import { describe, it, expect } from 'vitest';
import { dispatch, briefOf, onboarded } from './brief-support.mjs';

const FILE = '.loopwright/personas/checkout/builder.md';
const persona = (...lines) => ({ [FILE]: `${['You are Vera, the builder of checkout.', ...lines].join('\n')}\n` });

describe('a persona with a fence that never closes', () => {
  it('is refused, naming the file and the line, because it would swallow the rest of the prompt', async () => {
    const result = await dispatch(await onboarded(persona('Run this:', '```', 'npm test')), briefOf('coder'));
    expect(result.code).toBe(1);
    expect(result.out).toBe(`REFUSED brief: ${FILE} has a fence that never closes, from line 3`);
  });

  it('is refused when the part for a direct session is the one that closes it, since a dispatch does not carry that part', async () => {
    const files = persona('```', 'npm test', '<!-- direct session -->', '```');
    expect((await dispatch(await onboarded(files), briefOf('coder'))).out).toContain('never closes, from line 2');
  });

  it('is fine when every fence closes, and for a reviewer whose builder is the one that is broken', async () => {
    const root = await onboarded(persona('```', 'npm test', '```', 'Then stop.'));
    expect((await dispatch(root, briefOf('coder'))).code).toBe(0);
    const broken = await onboarded(persona('```', 'npm test'));
    expect((await dispatch(broken, briefOf('reviewer'))).code).toBe(0);
  });
});
