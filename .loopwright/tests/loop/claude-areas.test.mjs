import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { areasInner, placeBlock } from '../../loop/lib/claude-areas.mjs';
import { mapOf } from './onboard-support.mjs';
import { mappedShop, personaOf, personaPath, send, sendAll } from './personas-support.mjs';

const START = '<!-- loopwright:areas:start -->';
const END = '<!-- loopwright:areas:end -->';
const SECTION = '<!-- loopwright:start -->\nthe section\n<!-- loopwright:end -->';
const claudeOf = (root) => readFileSync(join(root, 'CLAUDE.md'), 'utf8');

describe('the block of areas in CLAUDE.md, as text', () => {
  it('goes after the loopwright section, and leaves what the person wrote as it was', () => {
    const before = `# Mine\n\nText.\n\n${SECTION}\n\nMore of mine.\n`;
    const { text } = placeBlock(before, 'LIST');
    expect(text).toBe(`# Mine\n\nText.\n\n${SECTION}\n\n${START}\nLIST\n${END}\n\nMore of mine.\n`);
  });

  it('goes at the end when there is no section, and makes the file when there is none', () => {
    expect(placeBlock('# Mine\nno newline at the end', 'LIST').text).toBe(`# Mine\nno newline at the end\n\n${START}\nLIST\n${END}\n`);
    expect(placeBlock('', 'LIST').text).toBe(`${START}\nLIST\n${END}\n`);
  });

  it('is replaced where it is, byte for byte around it, CRLF included', () => {
    const before = `# Mine\r\n${START}\r\nOLD\r\nOLDER\r\n${END}\r\nafter\r\n`;
    expect(placeBlock(before, 'NEW\nLIST').text).toBe(`# Mine\r\n${START}\r\nNEW\r\nLIST\r\n${END}\r\nafter\r\n`);
    const again = placeBlock(placeBlock(before, 'NEW').text, 'NEW').text;
    expect(again).toBe(placeBlock(before, 'NEW').text);
  });

  it('takes the line ending of the section for a block that is new', () => {
    const { text } = placeBlock(`${SECTION.replaceAll('\n', '\r\n')}\r\nmine\r\n`, 'LIST');
    expect(text).toBe(`${SECTION.replaceAll('\n', '\r\n')}\r\n\r\n${START}\r\nLIST\r\n${END}\r\nmine\r\n`);
  });

  it.each([
    ['a start with no end', `a\n${START}\nb\n`],
    ['an end with no start', `a\n${END}\nb\n`],
    ['an end before the start', `${END}\n${START}\n`],
    ['two starts', `${START}\n${END}\n${START}\n${END}\n`],
  ])('is refused for %s, naming the markers', (_, text) => {
    const result = placeBlock(text, 'LIST');
    expect(result.error).toMatch(/loopwright:areas/);
    expect(result.text).toBeUndefined();
  });
});

describe('the list of areas', () => {
  const map = {
    areas: [
      { id: 'checkout', paths: ['src/checkout/**', 'src/cart/**'], names: { builder: 'Vera', reviewer: 'Otto' } },
      { id: 'rest', paths: [], names: { builder: 'Tomas', reviewer: 'Lena' } },
    ],
  };

  it('has a line for each area with its paths, its builder and the path of that persona, and says to take the persona on', () => {
    const list = areasInner(map).split('\n');
    expect(list).toContain('- `checkout`: src/checkout/**, src/cart/**. Builder: Vera, `.loopwright/personas/checkout/builder.md`');
    expect(list).toContain('- `rest`: everything that no other area covers. Builder: Tomas, `.loopwright/personas/rest/builder.md`');
    const text = areasInner(map).replace(/\s+/g, ' ');
    expect(text).toMatch(/read the builder persona.*take it on.*closing part.*directly/);
    expect(text).toMatch(/Nothing forces your session into a role/);
    expect(text).toMatch(/dispatches gets its persona from the loop/);
  });
});

describe('CLAUDE.md while the personas are written', () => {
  it('gets the list when the last persona is on disk, and not before', async () => {
    const root = await mappedShop({ 'CLAUDE.md': `# Shop\n\n${SECTION}\n` });
    await sendAll(root, ['checkout', 'catalog']);
    expect(claudeOf(root)).not.toContain(START);
    await send(root, personaOf(root, 'rest', 'builder'));
    await send(root, personaOf(root, 'rest', 'reviewer'));
    const text = claudeOf(root);
    expect(text.indexOf(END)).toBeGreaterThan(text.indexOf('<!-- loopwright:end -->'));
    for (const { id, names } of mapOf(root).areas) expect(text).toContain(`${names.builder}, \`${personaPath(id, 'builder')}\``);
  });

  it('refuses a start with no end, before it writes any persona, and touches nothing', async () => {
    const root = await mappedShop();
    writeFileSync(join(root, 'CLAUDE.md'), `# Shop\n${START}\nhalf\n`);
    const result = await send(root, personaOf(root, 'checkout', 'builder'));
    expect(result.code).toBe(1);
    expect(result.out).toMatch(/CLAUDE\.md has 1 <!-- loopwright:areas:start --> and 0 <!-- loopwright:areas:end -->/);
    expect(claudeOf(root)).toBe(`# Shop\n${START}\nhalf\n`);
    expect(existsSync(join(root, '.loopwright/personas'))).toBe(false);
  });
});
