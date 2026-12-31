import { describe, it, expect } from 'vitest';
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { personaText, whoOwns } from '../../loop/lib/personas.mjs';
import { AREAS, answerAll, mapOf, shop } from './onboard-support.mjs';

const MAP = {
  areas: [
    { id: 'checkout', paths: ['src/checkout/**', 'tests/checkout/**'] },
    { id: 'catalog', paths: ['src/catalog/**'] },
    { id: 'rest', paths: [] },
  ],
};
const TRACKED = ['src/checkout/place.ts', 'src/checkout/totals.ts', 'tests/checkout/place.test.ts', 'src/catalog/list.ts', 'src/catalog/price.ts', 'src/catalog/more.ts', 'README.md', 'package-lock.json'];
const none = { others: [], tie: [] };

describe('who a list of paths belongs to', () => {
  it.each([
    ['files in one area', ['src/checkout/place.ts', 'src/checkout/totals.ts'], { area: 'checkout', ...none }],
    ['a folder of one area', ['src/checkout/**'], { area: 'checkout', ...none }],
    ['a file that does not exist yet', ['src/checkout/new.ts'], { area: 'checkout', ...none }],
    ['files in two areas, the owner of most first', ['src/checkout/place.ts', 'src/checkout/totals.ts', 'src/catalog/list.ts'], { area: 'checkout', others: ['catalog'], tie: [] }],
    ['a folder and a file of another area', ['src/checkout/**', 'src/catalog/list.ts', 'src/checkout/place.ts'], { area: 'checkout', others: ['catalog'], tie: [] }],
    ['a folder that holds more of one area than of another', ['src/**'], { area: 'catalog', others: ['checkout'], tie: [] }],
    ['files that no area covers', ['README.md', 'package-lock.json'], { area: 'rest', ...none }],
    ['an area and a file that nobody covers', ['src/checkout/place.ts', 'src/checkout/totals.ts', 'README.md'], { area: 'checkout', others: ['rest'], tie: [] }],
    ['a folder where nothing is tracked yet, in an area', ['tests/checkout/new/**'], { area: 'checkout', ...none }],
    ['a folder where nothing is tracked yet, in no area', ['src/loyalty/**'], { area: 'rest', ...none }],
    ['a tie', ['src/checkout/place.ts', 'src/catalog/list.ts'], { area: null, others: [], tie: ['checkout', 'catalog'] }],
    ['a tie with a third area touched', ['src/checkout/place.ts', 'src/catalog/list.ts', 'README.md', 'src/checkout/**', 'src/catalog/**'], { area: null, others: ['rest'], tie: ['checkout', 'catalog'] }],
    ['no paths at all: nobody owns the work, which is not rest', [], { area: null, ...none }],
  ])('%s', (_, paths, expected) => {
    expect(whoOwns(MAP, paths, TRACKED)).toEqual(expected);
  });

  it('counts each path once, so that a folder is one vote and not one per file', () => {
    expect(whoOwns(MAP, ['src/catalog/**', 'src/checkout/place.ts', 'src/checkout/totals.ts'], TRACKED).area).toBe('checkout');
  });

  describe('a tie inside one path', () => {
    const six = ['src/checkout/a.ts', 'src/checkout/b.ts', 'src/checkout/c.ts', 'src/catalog/a.ts', 'src/catalog/b.ts', 'src/catalog/c.ts'];

    it('is a tie of the whole answer, when nothing else votes', () => {
      expect(whoOwns(MAP, ['src/**'], six)).toEqual({ area: null, others: [], tie: ['checkout', 'catalog'] });
    });

    it('is broken by one more file in one of the areas', () => {
      expect(whoOwns(MAP, ['src/**'], [...six, 'src/catalog/x.ts'])).toEqual({ area: 'catalog', others: ['checkout'], tie: [] });
    });

    it('gives a vote to each of the two, and the other paths decide', () => {
      expect(whoOwns(MAP, ['src/**', 'src/checkout/a.ts'], six)).toEqual({ area: 'checkout', others: ['catalog'], tie: [] });
      expect(whoOwns(MAP, ['src/**', 'src/checkout/a.ts', 'src/catalog/a.ts'], six).tie).toEqual(['checkout', 'catalog']);
    });
  });

  it('refuses a path that is not a file or a folder tree, naming it', () => {
    expect(() => whoOwns(MAP, ['src/*.ts'], TRACKED)).toThrow(/src\/\*\.ts/);
  });
});

describe('the text of a persona', () => {
  const setup = async () => {
    const root = shop();
    await answerAll(root, AREAS);
    return root;
  };
  const write = (root, area, role, text) => {
    mkdirSync(join(root, '.loopwright/personas', area), { recursive: true });
    writeFileSync(join(root, '.loopwright/personas', area, `${role}.md`), text);
  };

  it('is the file without the part for a direct session, with the name and the hash of the file', async () => {
    const root = await setup();
    const text = 'You are Vera, the checkout engineer.\nIt starts in place.ts.\n<!-- direct session -->\nPair with the person.\n';
    write(root, 'checkout', 'builder', text);
    const found = personaText(root, 'checkout', 'builder');
    expect(found).toEqual({ text: 'You are Vera, the checkout engineer.\nIt starts in place.ts.\n', name: mapOf(root).areas[0].names.builder, hash: expect.stringMatching(/^[0-9a-f]{64}$/) });
    expect(found.name).toBe('Vera');
  });

  it('is the whole file for a reviewer', async () => {
    const root = await setup();
    write(root, 'checkout', 'reviewer', 'You are Otto. You review checkout.\n');
    expect(personaText(root, 'checkout', 'reviewer').text).toBe('You are Otto. You review checkout.\n');
  });

  it('has only \\n for line endings, and the hash of the file as it is on disk', async () => {
    const root = await setup();
    const raw = 'You are Vera.\r\nIt starts in place.ts.\r\n<!-- direct session -->\r\nPair.\r\n';
    write(root, 'checkout', 'builder', raw);
    const found = personaText(root, 'checkout', 'builder');
    expect(found.text).toBe('You are Vera.\nIt starts in place.ts.\n');
    expect(found.hash).toBe(createHash('sha256').update(raw).digest('hex'));
  });

  it('says clearly what is wrong when there is none, or no such area or role', async () => {
    const root = await setup();
    expect(personaText(root, 'checkout', 'builder').error).toMatch(/\.loopwright\/personas\/checkout\/builder\.md.*loop onboard personas/);
    expect(personaText(root, 'nowhere', 'builder').error).toMatch(/no area "nowhere".*checkout, catalog, rest/);
    expect(personaText(root, 'checkout', 'coder').error).toMatch(/builder or reviewer/);
  });
});
