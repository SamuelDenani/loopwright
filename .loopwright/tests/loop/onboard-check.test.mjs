import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { runLoop } from '../../loop/cli.mjs';
import { AREAS, answerAll, lines, mapOf, onboard, report, reportOf, shop, stateOf, status } from './onboard-support.mjs';
import { personaPath, sendAll } from './personas-support.mjs';

const check = (root, input, ...args) => onboard(root, ['check', ...(input === undefined ? [] : ['--input', '-']), ...args], input);

/** A shop whose areas have these test commands (`null` for none). */
async function withTests(tests, files = {}) {
  const root = shop(files);
  await answerAll(root, AREAS);
  for (const area of ['checkout', 'catalog', 'rest']) await report(root, reportOf(area, { test: tests[area] ?? null }));
  return root;
}

const PASSING = { checkout: { run: 'echo fine' }, catalog: { run: 'true' } };
const failing = (extra = {}) => ({ ...PASSING, catalog: { run: 'for i in $(seq 1 30); do echo "out $i"; done; exit 3', ...extra } });

describe('loop onboard check', () => {
  it('records the phase when every command passes, and says that an area has no test command', async () => {
    const root = await withTests(PASSING);
    const result = await check(root);
    expect(result.code).toBe(0);
    expect(result.out).toMatch(/checkout: passed/);
    expect(result.out).toMatch(/rest: no test command/);
    expect(stateOf(root).phases.check).toBe('2026-01-02');
    expect((await status(root)).phases.check).toBe('2026-01-02');
  });

  it('is refused for a command that fails, with the area, the command, the exit code and the end of the output', async () => {
    const root = await withTests(failing());
    const before = readFileSync(join(root, '.loopwright/map.yml'), 'utf8');
    const result = await check(root);
    expect(result.code).toBe(1);
    expect(result.out).toMatch(/^REFUSED check: catalog: run .*seq 1 30.* exited with code 3/m);
    expect(result.out).toContain('out 30');
    expect(result.out).toContain('out 11');
    expect(result.out).not.toContain('out 10\n');
    expect(readFileSync(join(root, '.loopwright/map.yml'), 'utf8')).toBe(before);
    expect(stateOf(root).phases.check).toBeUndefined();
  });

});

describe('loop onboard check, a command that fails', () => {
  it('tells a failing needs from a failing run, and does not run the test after it', async () => {
    const root = await withTests({ ...PASSING, catalog: { needs: 'echo db is down; exit 7', run: 'echo ran > ran.txt' } });
    const result = await check(root);
    expect(result.out).toMatch(/catalog: needs .*db is down.* exited with code 7/);
    expect(result.out).toContain('db is down');
    expect(existsSync(join(root, 'ran.txt'))).toBe(false);
  });

});

describe('loop onboard check, a red area', () => {
  it('passes once the person says why it is red, and the reason is in the map', async () => {
    const root = await withTests(failing());
    const result = await check(root, { red: { catalog: 'the price service is not mocked yet' } });
    expect(result.code).toBe(0);
    expect(result.out).toMatch(/catalog: red, accepted: the price service is not mocked yet/);
    expect(mapOf(root).areas.find(({ id }) => id === 'catalog').test.red).toBe('the price service is not mocked yet');
    expect(stateOf(root).phases.check).toBe('2026-01-02');
    expect((await status(root)).check.red).toEqual({ catalog: 'the price service is not mocked yet' });
  });

  it('keeps an accepted reason while the command still fails, and drops it by itself when it passes', async () => {
    const root = await withTests(failing());
    await check(root, { red: { catalog: 'not mocked yet' } });
    expect((await check(root)).code).toBe(0);
    const map = join(root, '.loopwright/map.yml');
    writeFileSync(map, readFileSync(map, 'utf8').replace(/exit 3/, 'exit 0'));
    expect((await check(root)).code).toBe(0);
    expect(mapOf(root).areas.find(({ id }) => id === 'catalog').test.red).toBeUndefined();
  });

});

describe('loop onboard check, how it runs', () => {
  it('runs each distinct command once, from the root, with stdin closed, and prints it before it runs', async () => {
    const root = await withTests({ checkout: { run: 'echo x >> count.txt; cat > /dev/null; touch started' }, catalog: { run: 'echo x >> count.txt; cat > /dev/null; touch started' } });
    const seen = [];
    const result = await runLoop(['onboard', 'check'], { root, home: root, now: new Date('2026-01-02T03:04:05Z'), stdin: () => '', log: (line) => seen.push([line, existsSync(join(root, 'started'))]) });
    expect(result.code).toBe(0);
    expect(readFileSync(join(root, 'count.txt'), 'utf8')).toBe('x\n');
    expect(seen).toEqual([['$ echo x >> count.txt; cat > /dev/null; touch started', false]]);
  });

  it('prints the commands in the output when nobody is listening', async () => {
    const root = await withTests(PASSING);
    expect(lines((await check(root)).out)).toEqual(expect.arrayContaining(['$ echo fine', '$ true']));
  });

  it('stops a command at the time limit, and says so', async () => {
    const root = await withTests({ ...PASSING, catalog: { run: 'sleep 20' } });
    const result = await check(root, undefined, '--timeout', '1');
    expect(result.code).toBe(1);
    expect(result.out).toMatch(/catalog: run .*sleep 20.* was stopped after 1 s/);
  });

});

describe('loop onboard check, what it refuses', () => {
  it.each([
    ['an area that does not exist', { red: { nowhere: 'x' } }, /unknown area "nowhere"/],
    ['an area with no test command', { red: { rest: 'x' } }, /rest has no test command/],
    ['no reason', { red: { catalog: ' ' } }, /red\.catalog must say why/],
    ['a field that is not one', { reds: {} }, /unknown field "reds"/],
  ])('refuses %s before it runs anything', async (_, input, expected) => {
    const root = await withTests(failing({ run: 'touch ran.txt; exit 1' }));
    const result = await check(root, input);
    expect(result.code).toBe(1);
    expect(result.out).toMatch(expected);
    expect(existsSync(join(root, 'ran.txt'))).toBe(false);
  });

});

describe('loop onboard check, what it leaves true', () => {
  it('is taken back when a test changes in map.yml after it', async () => {
    const root = await withTests(PASSING);
    await check(root);
    const map = join(root, '.loopwright/map.yml');
    writeFileSync(map, readFileSync(map, 'utf8').replace('echo fine', 'echo other'));
    const after = await status(root);
    expect(after.phases.check).toBeNull();
    expect(after.check.changed).toEqual(['checkout']);
    expect((await check(root)).code).toBe(0);
    expect((await status(root)).phases.check).toBe('2026-01-02');
  });

  it('needs the areas mapped, and a started onboarding', async () => {
    const fresh = shop();
    expect((await check(fresh)).out).toMatch(/was not started/);
    const half = shop();
    await answerAll(half, AREAS);
    expect((await check(half)).out).toMatch(/not mapped yet: checkout, catalog, rest/);
  });

  it('writes the list of areas into CLAUDE.md again, when the personas are complete', async () => {
    const root = await withTests(PASSING);
    await sendAll(root);
    const claude = join(root, 'CLAUDE.md');
    writeFileSync(claude, readFileSync(claude, 'utf8').replace(/- `catalog`.*\n/, ''));
    expect(readFileSync(claude, 'utf8')).not.toContain(personaPath('catalog', 'builder'));
    await check(root);
    expect(readFileSync(claude, 'utf8')).toContain(personaPath('catalog', 'builder'));
  });
});
