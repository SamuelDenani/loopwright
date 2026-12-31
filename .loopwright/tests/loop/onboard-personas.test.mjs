import { describe, it, expect } from 'vitest';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { lines, onboard, stateOf, status } from './onboard-support.mjs';
import { bodyOf, edit, mappedShop, personaOf, personaPath, read, send, sendAll } from './personas-support.mjs';

const refusals = (result) => lines(result.out).filter((line) => line.startsWith('REFUSED personas:'));

describe('loop onboard personas', () => {
  it('writes the persona at once, keeps the hash of what it wrote, and says what is left', async () => {
    const root = await mappedShop();
    const result = await send(root, personaOf(root, 'checkout', 'builder'));
    expect(result.code).toBe(0);
    expect(read(root, personaPath('checkout', 'builder'))).toBe(`${bodyOf(root, 'checkout', 'builder')}\n`);
    expect(stateOf(root).written['checkout/builder']).toMatch(/^[0-9a-f]{64}$/);
    expect(result.out).toMatch(/5 personas are still to write/);
    expect((await status(root)).personas.missing).toHaveLength(5);
  });

  it('is done when every area has both files, and a file that is gone makes it not done, whatever the date says', async () => {
    const root = await mappedShop();
    await sendAll(root);
    const done = await status(root);
    expect(done.phases.personas).toBe('2026-01-02');
    expect(done.personas).toEqual({ missing: [], proposals: [] });
    writeFileSync(join(root, personaPath('catalog', 'reviewer')), '');
    const after = await status(root);
    expect(after.phases.personas).toBeNull();
    expect(after.personas.missing).toEqual([{ area: 'catalog', role: 'reviewer' }]);
    expect(lines((await onboard(root, ['status'])).out).join('\n')).toMatch(/personas +not done: .*catalog reviewer/);
  });

  it('is refused for an area that has no report yet, an unknown one, a role that is not one, and a field that is not one', async () => {
    const root = await mappedShop();
    const unmapped = await mappedShop();
    const map = join(unmapped, '.loopwright/map.yml');
    writeFileSync(map, readFileSync(map, 'utf8').replace(/ {4}does: catalog does its part\.\n/, ''));
    expect(refusals(await send(unmapped, personaOf(unmapped, 'catalog', 'builder'))).join('\n')).toMatch(/catalog.*loop onboard map/);
    const bad = await send(root, { area: 'nowhere', role: 'coder', body: 'x', mood: 'blue' });
    expect(refusals(bad)).toHaveLength(3);
    expect(bad.out).toMatch(/unknown area "nowhere".*checkout, catalog, rest/);
    expect(bad.out).toMatch(/role "coder"/);
    expect(bad.out).toMatch(/unknown field "mood"/);
  });
});

const lineCount = (count) => Array.from({ length: count }, (_, index) => `Fact ${index + 1}.`).join('\n');
const CASES = [
  ['does not open with its name', (root) => ({ ...personaOf(root, 'checkout', 'reviewer'), body: 'You are Nobody.\n' }), /first line.*You are Otto/],
  ['has a letter right after its name', (root) => ({ ...personaOf(root, 'checkout', 'reviewer'), body: 'You are Ottoman, a reviewer.\n' }), /first line.*You are Otto/],
  ['is over 80 lines, the part for direct sessions included', (root) => personaOf(root, 'checkout', 'builder', lineCount(77)), /81 lines.*80/],
  ['is empty', (root) => ({ ...personaOf(root, 'checkout', 'builder'), body: ' \n' }), /body is empty/],
  ['has front matter', (root) => ({ ...personaOf(root, 'checkout', 'reviewer'), body: `---\nname: x\n---\n${bodyOf(root, 'checkout', 'reviewer')}` }), /front matter/],
  ['is a builder with no part for direct sessions', (root) => ({ ...personaOf(root, 'checkout', 'builder'), body: 'You are Vera.\nIt starts in src/checkout/place.ts:1.' }), /builder.*one line.*direct session.*none/],
  ['is a builder with two', (root) => personaOf(root, 'checkout', 'builder', '<!-- direct session -->'), /builder.*one line.*direct session.*2/],
  ['is a reviewer with one', (root) => ({ ...personaOf(root, 'checkout', 'reviewer'), body: `${bodyOf(root, 'checkout', 'reviewer')}\n<!-- direct session -->\n` }), /reviewer.*no direct session/],
  ['names a path that is not there', (root) => personaOf(root, 'checkout', 'builder', 'It is also in src/checkout/gone.ts.'), /line 3.*src\/checkout\/gone\.ts.*does not exist/],
  ['names a line that is not there', (root) => personaOf(root, 'checkout', 'builder', 'See src/checkout/place.ts:99.'), /no line 99/],
];


describe('a persona that breaks a rule', () => {
  it.each(CASES)('is refused when it %s, and nothing is written', async (_, make, expected) => {
    const root = await mappedShop();
    const result = await send(root, make(root));
    expect(result.code).toBe(1);
    expect(result.out).toMatch(expected);
    expect(existsSync(join(root, '.loopwright/personas'))).toBe(false);
  });

  it('is refused with every problem at once', async () => {
    const root = await mappedShop();
    const result = await send(root, { area: 'checkout', role: 'builder', body: `You are Nobody.\nSee src/checkout/gone.ts and src/checkout/place.ts:99.\n${lineCount(80)}` });
    expect(refusals(result).length).toBeGreaterThanOrEqual(5);
  });

  it('is refused when the name that map.yml gives is missing', async () => {
    const root = await mappedShop();
    const persona = personaOf(root, 'checkout', 'builder');
    const map = join(root, '.loopwright/map.yml');
    writeFileSync(map, readFileSync(map, 'utf8').replace(/^ {4}names:(?: .*)?\n(?: {6}.*\n)*/m, ''));
    expect((await send(root, persona)).out).toMatch(/no name for the builder of checkout/);
  });
});

describe('a persona that somebody edited by hand', () => {
  it('stays, and the new text is beside it as a proposal, and the output says so', async () => {
    const root = await mappedShop();
    await send(root, personaOf(root, 'checkout', 'builder'));
    edit(root);
    const edited = read(root, personaPath('checkout', 'builder'));
    const again = await send(root, personaOf(root, 'checkout', 'builder', 'The new text.'));
    expect(again.code).toBe(0);
    expect(again.out).toContain(personaPath('checkout', 'builder', 'proposed.md'));
    expect(again.out).toMatch(/edited by hand.*kept/);
    expect(read(root, personaPath('checkout', 'builder'))).toBe(edited);
    expect(read(root, personaPath('checkout', 'builder', 'proposed.md'))).toContain('The new text.');
    const waiting = await status(root);
    expect(waiting.personas.proposals).toEqual([{ area: 'checkout', role: 'builder', file: personaPath('checkout', 'builder', 'proposed.md') }]);
    expect((await onboard(root, ['status'])).out).toMatch(/Proposals wait for a person.*checkout builder/);
  });

  it('is replaced by the next one when nobody touched it, with no proposal', async () => {
    const root = await mappedShop();
    await send(root, personaOf(root, 'checkout', 'builder'));
    await send(root, personaOf(root, 'checkout', 'builder', 'A better text.'));
    expect(read(root, personaPath('checkout', 'builder'))).toContain('A better text.');
    expect(existsSync(join(root, personaPath('checkout', 'builder', 'proposed.md')))).toBe(false);
  });

});

describe('a persona that somebody edited by hand, afterwards', () => {
  it('is kept too when it exists and the CLI never wrote it', async () => {
    const root = await mappedShop();
    edit(root);
    const result = await send(root, personaOf(root, 'checkout', 'builder'));
    expect(result.out).toMatch(/kept/);
    expect(read(root, personaPath('checkout', 'builder'))).toContain('Edited by hand.');
    expect(existsSync(join(root, personaPath('checkout', 'builder', 'proposed.md')))).toBe(true);
  });

  it('takes the proposal away and updates the hash once the person took it', async () => {
    const root = await mappedShop();
    await send(root, personaOf(root, 'checkout', 'builder'));
    edit(root);
    await send(root, personaOf(root, 'checkout', 'builder', 'The new text.'));
    writeFileSync(join(root, personaPath('checkout', 'builder')), read(root, personaPath('checkout', 'builder', 'proposed.md')));
    expect((await status(root)).personas.proposals).toEqual([]);
    expect((await send(root, personaOf(root, 'checkout', 'builder', 'The new text.'))).code).toBe(0);
    expect(existsSync(join(root, personaPath('checkout', 'builder', 'proposed.md')))).toBe(false);
    await send(root, personaOf(root, 'checkout', 'builder', 'And after that.'));
    expect(read(root, personaPath('checkout', 'builder'))).toContain('And after that.');
  });

  it('is not written through a symlink, which could lead out of the repo', async () => {
    const root = await mappedShop();
    const outside = mkdtempSync(join(tmpdir(), 'lw-outside-'));
    mkdirSync(join(root, '.loopwright/personas'), { recursive: true });
    symlinkSync(outside, join(root, '.loopwright/personas/catalog'));
    const result = await send(root, personaOf(root, 'catalog', 'builder'));
    expect(result.out).toMatch(/symlink/);
    expect(readdirSync(outside)).toEqual([]);
  });
});
