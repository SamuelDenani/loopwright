/** What a skill that stops and starts again needs from the CLI: what an area contradicted, the files of `rest`, a clear shape for shortcuts. */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { SHORTCUTS } from '../../scripts/lib/shortcuts.mjs';
import { AREAS, answerAll, inNewProcess, onboard, report, reportOf, shop, stateOf, status } from './onboard-support.mjs';
import { check, personaOf, send, withTests } from './personas-support.mjs';

describe('what an area contradicted', () => {
  it('is kept in onboarding.yml, shown by status, replaced by the next report of that area and by nothing else', async () => {
    const root = shop();
    await answerAll(root);
    await report(root, reportOf('checkout', { contradicts: ['The tests need a runner that the config does not list.'] }));
    await report(root, reportOf('catalog', { contradicts: ['A second one.'] }));
    const first = await status(root);
    expect(first.contradicts).toEqual({ checkout: ['The tests need a runner that the config does not list.'], catalog: ['A second one.'] });
    expect(stateOf(root).contradicts.checkout).toHaveLength(1);
    const again = JSON.parse((await inNewProcess(root, ['status', '--json'])).out);
    expect(again.contradicts).toEqual(first.contradicts);
    await report(root, reportOf('checkout'));
    expect((await status(root)).contradicts).toEqual({ catalog: ['A second one.'] });
  });

  it('is empty when nobody contradicted anything', async () => {
    const root = shop();
    await answerAll(root);
    await report(root, reportOf('checkout'));
    expect((await status(root)).contradicts).toEqual({});
  });
});

describe('the shape that shortcuts expects', () => {
  it('names the seven keys that it takes', async () => {
    const root = shop();
    await onboard(root, ['start']);
    for (const [key, value] of Object.entries({ areas: AREAS, product: '', never: [], offLimits: [], replacing: [], commands: {} })) await onboard(root, ['answer', key, '--input', '-'], value);
    const { next } = await status(root);
    expect(next.key).toBe('shortcuts');
    for (const act of Object.keys(SHORTCUTS)) expect(next.expects).toContain(act);
  });
});

describe('the files of rest, for a mapper that cannot list them', () => {
  const many = Object.fromEntries(Array.from({ length: 205 }, (_, index) => [`misc/f${index}.txt`, 'x\n']));
  const layer = { '.loopwright/loop/x.mjs': 'x\n', '.claude/skills/onboard/SKILL.md': 'x\n', '.githooks/pre-push': 'x\n', 'docs/loopwright/principles.md': 'x\n', 'setup.sh': 'x\n', '.github/ISSUE_TEMPLATE/task.yml': 'x\n', 'src/generated/api.ts': 'x\n' };

  it('are the tracked files that no area claims, without off-limits paths and without the layer, at most 200, with the total', async () => {
    const root = shop({ ...many, ...layer });
    await answerAll(root);
    const { next } = await status(root);
    expect(next.areas).toContain('rest');
    expect(next.rest.files).toHaveLength(200);
    expect(next.rest.total).toBe(205 + 3);
    const small = shop({ ...layer });
    await answerAll(small);
    const files = (await status(small)).next.rest.files;
    expect(files).toEqual(['.github/workflows/ci.yml', 'README.md', 'package-lock.json']);
  });

  it('are given only while rest is still to map', async () => {
    const root = shop();
    await answerAll(root);
    for (const area of ['checkout', 'catalog', 'rest']) await report(root, reportOf(area));
    expect((await status(root)).next.rest).toBeUndefined();
  });
});

describe('a persona that still holds a placeholder', () => {
  it.each(['<path>', '<line>', '<path>:<line>'])('is refused for %s', async (placeholder) => {
    const root = await withTests({});
    const result = await send(root, personaOf(root, 'checkout', 'reviewer', `It broke in ${placeholder}.`));
    expect(result.code).toBe(1);
    expect(result.out).toMatch(/REFUSED personas:.*placeholder/);
  });
});

describe('check, with two areas that run the same commands', () => {
  it('runs the needs once and the run once, and the result counts for both', async () => {
    const same = { needs: 'echo n >> n.txt', run: 'echo r >> r.txt' };
    const root = await withTests({ checkout: same, catalog: same });
    const result = await check(root);
    expect(result.code).toBe(0);
    expect(readFileSync(join(root, 'n.txt'), 'utf8')).toBe('n\n');
    expect(readFileSync(join(root, 'r.txt'), 'utf8')).toBe('r\n');
    expect(result.out).toMatch(/checkout: passed/);
    expect(result.out).toMatch(/catalog: passed/);
  });
});
