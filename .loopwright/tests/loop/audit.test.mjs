/** `loop audit`: what is stale in the map and the personas. It writes nothing and asks no agent. */
import { describe, it, expect } from 'vitest';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { edit as editMap, shop } from './onboard-support.mjs';
import { edit as editPersona, personaOf, personaPath, send } from './personas-support.mjs';
import { audit, audited, lines, remove, rewrite } from './audit-support.mjs';
import { readYaml, writeYaml } from '../../loop/lib/files.mjs';
import { git, writeFiles } from './support.mjs';

describe('audit of a map that holds', () => {
  it('says so, exits 0, and writes nothing', async () => {
    const root = await audited();
    const before = git(root, 'status', '--porcelain');
    const result = await audit(root);
    expect(result).toEqual({ code: 0, out: 'Nothing is stale in the map or the personas.' });
    expect(git(root, 'status', '--porcelain')).toBe(before);
  });
});

describe('a line that a rule or a relation points at', () => {
  it('is reported when it is gone, and for a line that moved says where it went, which is no problem', async () => {
    const root = await audited();
    rewrite(root, 'src/checkout/place.ts', (text) => text.replace('  return total;\n', ''));
    rewrite(root, 'src/checkout/totals.ts', (text) => `// a comment\n${text}`);
    writeFiles(root, { 'src/billing/invoice.ts': 'export const invoice = 1;\n' });
    git(root, 'add', '-A');
    const result = await audit(root);
    expect(result.code).toBe(1);
    expect(lines(result)).toEqual([
      'STALE rule checkout: "A total is returned as it was." (src/checkout/place.ts:4) is gone: its line, `return total;`, is not in the file any more. Fix: loop onboard refresh checkout',
      'STALE uncovered rest: src/billing/** holds source that no area covers, and nobody accepted it when the areas were confirmed. Fix: loop onboard add \'src/billing/**\'',
      'NOTE moved checkout: the relation to catalog (src/checkout/totals.ts:1) moved from src/checkout/totals.ts:1 to src/checkout/totals.ts:2. It is no problem on its own.',
    ]);
  });

  it('is reported with its file gone, and a relation is told from a rule', async () => {
    const root = await audited();
    remove(root, 'src/checkout/totals.ts');
    const found = lines(await audit(root)).filter((line) => line.startsWith('STALE relation'));
    expect(found).toEqual(['STALE relation checkout: the relation to catalog (src/checkout/totals.ts:1) is gone: src/checkout/totals.ts is not there any more. Fix: loop onboard refresh checkout']);
  });

  it('moves to the nearest line when the same line is in the file twice', async () => {
    const root = await audited();
    rewrite(root, 'src/checkout/place.ts', () => '  return total;\n\n\n\n  return total;\n');
    const result = await audit(root);
    expect(result.code).toBe(0);
    expect(lines(result).filter((line) => line.includes('place.ts'))).toEqual([expect.stringMatching(/^NOTE moved checkout: .*moved from src\/checkout\/place\.ts:4 to src\/checkout\/place\.ts:5\./)]);
  });

  it('exits 0 when a line only moved', async () => {
    const root = await audited();
    rewrite(root, 'src/checkout/totals.ts', (text) => `// a comment\n${text}`);
    const result = await audit(root);
    expect(result.code).toBe(0);
    expect(lines(result)).toEqual(['Nothing is stale in the map or the personas.', expect.stringMatching(/^NOTE moved checkout/)]);
  });
});

describe('a source folder that no area covers', () => {
  it('is not reported when it was accepted with the areas, and a new one still is', async () => {
    const root = await audited({ 'src/tools/a.ts': 'export const a = 1;\n' });
    expect((await audit(root)).out).toBe('Nothing is stale in the map or the personas.');
    writeFiles(root, { 'src/tools/b.ts': 'export const b = 1;\n', 'src/other/c.ts': 'export const c = 1;\n' });
    git(root, 'add', '-A');
    expect(lines(await audit(root)).map((line) => line.split(':')[0])).toEqual(['STALE uncovered rest']);
    expect((await audit(root)).out).toContain('src/other/**');
    expect((await audit(root)).out).not.toContain('src/tools');
  });

  it('is not reported when it is off limits', async () => {
    const root = await audited();
    writeFiles(root, { 'src/generated/x.ts': 'export const x = 1;\n' });
    git(root, 'add', '-A');
    expect((await audit(root)).code).toBe(0);
  });
});

describe('a repo onboarded before the audit recorded what was accepted', () => {
  /** onboarding.yml as it was then: the answer to `areas` has no `accepted`. */
  function old(root) {
    const file = join(root, '.loopwright/onboarding.yml');
    const state = readYaml(file);
    delete state.answers.areas.accepted;
    writeYaml(file, state);
  }

  it('says once, for all the folders, that it cannot tell, and exits 0', async () => {
    const root = await audited({ 'src/tools/a.ts': 'export const a = 1;\n' });
    expect(readYaml(join(root, '.loopwright/onboarding.yml')).answers.areas.accepted).toEqual(['src/tools/**']);
    old(root);
    writeFiles(root, { 'src/other/c.ts': 'export const c = 1;\n' });
    git(root, 'add', '-A');
    const result = await audit(root);
    expect(result.code).toBe(0);
    expect(lines(result)).toEqual(['Nothing is stale in the map or the personas.', 'NOTE uncovered rest: src/other/**, src/tools/** hold source that no area covers. What the person accepted when the areas were confirmed was not recorded then, so the audit cannot tell. Answer the areas again to record it.']);
  });

  it('still counts a folder as a problem when the areas were confirmed with nothing left over', async () => {
    const root = await audited();
    expect(readYaml(join(root, '.loopwright/onboarding.yml')).answers.areas.accepted).toEqual([]);
    writeFiles(root, { 'src/billing/invoice.ts': 'export const invoice = 1;\n' });
    git(root, 'add', '-A');
    expect((await audit(root)).code).toBe(1);
  });
});

describe('a persona', () => {
  it('is reported when it is missing', async () => {
    const root = await audited();
    remove(root, personaPath('checkout', 'reviewer'));
    expect(lines(await audit(root))).toEqual(['STALE persona-missing checkout: the reviewer persona is not on disk (.loopwright/personas/checkout/reviewer.md). Fix: loop onboard refresh checkout']);
  });

  it('is reported when a path in it is gone', async () => {
    const root = await audited();
    rewrite(root, personaPath('catalog', 'builder'), (text) => `${text.replace('<!-- direct session -->', 'Look at src/catalog/gone.ts.\n<!-- direct session -->')}`);
    const found = lines(await audit(root)).filter((line) => line.includes('persona-path'));
    expect(found).toEqual(['STALE persona-path catalog: the builder persona, line 3: "src/catalog/gone.ts" does not exist in this repo. Fix: loop onboard refresh catalog']);
  });

  it('is reported when it holds another test command than the map', async () => {
    const root = await audited();
    editMap(root, 'run: echo fine', 'run: echo other');
    expect(lines(await audit(root))).toEqual(['STALE persona-command checkout: the builder does not hold the test command of the map (echo other). Fix: loop onboard refresh checkout']);
  });

  it('is reported when a proposal waits for a choice', async () => {
    const root = await audited();
    editPersona(root);
    await send(root, personaOf(root, 'checkout', 'builder', 'New.'));
    expect(lines(await audit(root))).toEqual(['STALE proposal checkout: .loopwright/personas/checkout/builder.proposed.md waits for a choice. Fix: take what you want of it into .loopwright/personas/checkout/builder.md, then delete the proposal']);
  });
});

describe('an audit that cannot run', () => {
  it('exits 2 with no map, and for an argument that it does not know', async () => {
    const result = await audit(shop());
    expect(result.code).toBe(2);
    expect(result.out).toContain('no .loopwright/map.yml');
    const root = await audited();
    expect((await audit(root, '--now')).code).toBe(2);
    expect((await audit(root, '--rfc', 'x')).code).toBe(2);
    writeFileSync(join(root, '.loopwright/map.yml'), 'areas: 3\n');
    expect((await audit(root)).code).toBe(2);
  });
});
