import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { callLoop } from './support.mjs';
import { answerWith, briefOf, dispatch, onboarded } from './brief-support.mjs';
import { answer, onboard, shop } from './onboard-support.mjs';

const TWO = ['src/checkout/place.ts', 'src/checkout/totals.ts', 'src/catalog/list.ts'];
const at = (text, part) => {
  const found = text.indexOf(part);
  expect(found, `"${part}" is in the prompt`).toBeGreaterThanOrEqual(0);
  return found;
};

describe('loop brief, for a coder in one area', () => {
  it('opens with the first line of that builder, with no direct session part, and has the commands and spellings of the repo', async () => {
    const { code, out } = await dispatch(await onboarded(), briefOf('coder'));
    expect(code).toBe(0);
    expect(out.split('\n')[0]).toMatch(/^You are Vera, the builder of checkout\./);
    expect(out).not.toMatch(/direct session|Pair with the person/);
    expect(out).toContain('- test: go test ./...');
    expect(out).toContain('`t.Skip(`');
  });

  it('holds the persona, the facts of the repo, the brief and the shape to answer in, in that order', async () => {
    const { out } = await dispatch(await onboarded(), briefOf('coder'));
    const parts = ['You are Vera', 'A paid order is never charged twice.', 'src/generated/**: generated from the schema', 'go test ./...', '`t.Skip(`', 'Task #61: Accept a gift card', 'Done when: A1 proven', '"outcome": "done"'];
    const places = parts.map((part) => at(out, part));
    expect(places).toEqual([...places].sort((a, b) => a - b));
  });

  it('gives the answer shape of its own role and no other, and the name to commit under', async () => {
    const root = await onboarded();
    const coder = (await dispatch(root, briefOf('coder'))).out;
    expect(coder).toContain('"commits"');
    expect(coder).not.toContain('"verdict"');
    expect(coder).toContain('git -c author.name="loopwright/Vera" commit');
    const reviewer = (await dispatch(root, briefOf('reviewer'))).out;
    expect(reviewer).toContain('"verdict"');
    expect(reviewer).not.toContain('"commits"');
    expect(reviewer).not.toContain('author.name');
  });

  it('takes the reviewer persona for a reviewer and the builder for the planner and the investigator', async () => {
    const root = await onboarded();
    expect((await dispatch(root, briefOf('reviewer'))).out).toMatch(/^You are Otto/);
    for (const role of ['planner', 'investigator']) expect((await dispatch(root, briefOf(role))).out).toMatch(/^You are Vera/);
  });
});

describe('loop brief, for paths in two areas', () => {
  it('carries the rules and relations of the other area, and the relation of the main one that names it', async () => {
    const { out } = await dispatch(await onboarded(), briefOf('coder', { paths: TWO }));
    expect(out.split('\n')[0]).toMatch(/^You are Vera/);
    expect(out).toContain('### catalog');
    expect(out).toContain('Rule: A price is never negative. (src/catalog/price.ts:1)');
    expect(out).toContain('checkout consumes catalog: Prices come from it. (src/checkout/totals.ts:1)');
    expect(at(out, '### catalog')).toBeLessThan(at(out, '## This repo'));
  });

  it('is refused on a tie, naming the areas, and goes through once the brief names the area', async () => {
    const root = await onboarded();
    const tie = ['src/checkout/place.ts', 'src/catalog/list.ts'];
    const refused = await dispatch(root, briefOf('coder', { paths: tie }));
    expect(refused.code).toBe(1);
    expect(refused.out).toMatch(/^REFUSED brief: .*tie between checkout and catalog/);
    const named = await dispatch(root, briefOf('coder', { paths: tie, area: 'catalog' }));
    expect(named.code).toBe(0);
    expect(named.out.split('\n')[0]).toMatch(/^You are /);
    expect(named.out).not.toMatch(/^You are Vera/);
  });
});

describe('loop brief, when it cannot build the prompt', () => {
  it('prints each problem of the brief on a line of its own, and exits 1', async () => {
    const input = briefOf('coder', { paths: ['src/generated/api.ts'], model: 'opus' });
    delete input.done;
    const { code, out } = await dispatch(await onboarded(), input);
    expect(code).toBe(1);
    expect(out.split('\n')).toHaveLength(3);
    expect(out.split('\n').every((line) => line.startsWith('REFUSED brief: '))).toBe(true);
  });

  it('says to run /onboard when there is no map, or onboarding is not complete', async () => {
    const bare = await dispatch(shop(), briefOf('coder'));
    expect(bare).toMatchObject({ code: 1 });
    expect(bare.out).toMatch(/no .*map\.yml.*\/onboard/);
    const half = shop();
    await onboard(half, ['start']);
    await answer(half, 'product', 'A shop.');
    const result = await dispatch(half, briefOf('coder'));
    expect(result.code).toBe(1);
    expect(result.out).toMatch(/onboarding is not complete.*\/onboard.*Next: /);
  });

  it('is refused for input that is not JSON, and could not run for a file that is not there', async () => {
    const root = await onboarded();
    expect((await callLoop(['brief', '--input', '-'], { root, stdin: '{' })).out).toMatch(/^REFUSED brief: the brief is not JSON/);
    expect((await callLoop(['brief', '--input', join(root, 'none.json')], { root })).code).toBe(2);
    expect((await callLoop(['brief'], { root })).code).toBe(2);
  });
});

describe('loop brief --out', () => {
  const out = (root, path, input = briefOf('coder')) => dispatch(root, input, '--out', path);

  it('writes the prompt to the file and prints where it is, not the prompt', async () => {
    const root = await onboarded();
    const { code, out: printed } = await out(root, 'prompts/61.md');
    expect(code).toBe(0);
    expect(readFileSync(join(root, 'prompts/61.md'), 'utf8')).toBe((await dispatch(root, briefOf('coder'))).out);
    expect(printed).toMatch(/prompts\/61\.md$/);
    expect(printed).not.toContain('You are');
  });

  it.each([['inside .loopwright/', '.loopwright/prompt.md', /inside \.loopwright/], ['a tracked file', 'README.md', /tracked file/], ['a path that reaches back into it', 'docs/../.loopwright/x.md', /inside \.loopwright/]])('refuses to write %s', async (_, path, why) => {
    const root = await onboarded();
    const result = await out(root, path);
    expect(result.code).toBe(1);
    expect(result.out).toMatch(why);
    expect(existsSync(join(root, path))).toBe(path === 'README.md');
    expect(readFileSync(join(root, 'README.md'), 'utf8')).toBe('# shop\n');
  });

  it('writes nothing when the brief is refused', async () => {
    const root = await onboarded();
    expect((await out(root, 'p.md', briefOf('coder', { title: '' }))).code).toBe(1);
    expect(existsSync(join(root, 'p.md'))).toBe(false);
  });
});

describe('loop answer', () => {
  const body = '```json\n{"outcome":"blocked","waitsFor":" the migration "}\n```';

  it('prints the accepted answer as JSON, normalised', async () => {
    const result = await answerWith('/nonexistent', `Stuck.\n${body}`, '--role', 'coder');
    expect(result).toEqual({ code: 0, out: JSON.stringify({ outcome: 'blocked', waitsFor: 'the migration' }, null, 2) });
  });

  it('refuses an answer in another shape, with the rule answer', async () => {
    const result = await answerWith('/nonexistent', 'done!', '--role', 'coder');
    expect(result.code).toBe(1);
    expect(result.out).toMatch(/^REFUSED answer: .*has none/);
  });

  it('wants a role that exists, and both arguments', async () => {
    expect((await answerWith('/nonexistent', body, '--role', 'tester')).out).toMatch(/^REFUSED answer: role "tester" is none of planner, coder, reviewer, investigator/);
    expect((await answerWith('/nonexistent', body)).code).toBe(2);
    expect((await callLoop(['answer', '--role', 'coder'], { root: '/nonexistent' })).code).toBe(2);
  });
});
