import { describe, it, expect } from 'vitest';
import { readAnswer } from '../../loop/lib/outcome.mjs';

const REAL = { outcome: 'blocked', waitsFor: 'The migration.' };
const OTHER = { outcome: 'blocked', waitsFor: 'Something else.' };
const body = (value = REAL) => JSON.stringify(value);
const read = (message) => readAnswer(message, 'coder');
const whatOf = ({ problems }) => problems.map(({ what }) => what);
const NONE = [expect.stringMatching(/exactly one json block.*has none/)];

describe('a fence, read the way Markdown reads it', () => {
  it.each([
    ['three spaces of indent', `   \`\`\`json\n${body()}\n   \`\`\``],
    ['a tilde fence', `~~~json\n${body()}\n~~~`],
    ['a longer fence', `\`\`\`\`json\n${body()}\n\`\`\`\``],
    ['a longer tilde fence, closed by a longer one', `~~~~json\n${body()}\n~~~~~~`],
    ['a closing fence with three spaces and blanks after it', `\`\`\`json\n${body()}\n   \`\`\`  `],
    ['an info string of any letter case', `\`\`\`JSON\n${body()}\n\`\`\``],
    ['an info string with blanks around it', `\`\`\`  Json  \n${body()}\n\`\`\``],
    ['json first and something else after it', `\`\`\`json title="answer"\n${body()}\n\`\`\``],
  ])('counts as a block: %s', (_, message) => {
    expect(read(`Done.\n\n${message}\n\nThat is all.`)).toEqual({ problems: [], value: REAL });
  });

  it.each([
    ['four spaces of indent, which is code', `    \`\`\`json\n    ${body()}\n    \`\`\``],
    ['a quote', `> \`\`\`json\n> ${body()}\n> \`\`\``],
    ['a list item', `- item\n\n      \`\`\`json\n      ${body()}\n      \`\`\``],
    ['jsonc', `\`\`\`jsonc\n${body()}\n\`\`\``],
    ['json5', `\`\`\`json5\n${body()}\n\`\`\``],
    ['no language', `\`\`\`\n${body()}\n\`\`\``],
    ['a fence that is on one line', `\`\`\`json ${body()}\`\`\``],
  ])('does not count as a block: %s', (_, message) => {
    expect(whatOf(read(message))).toEqual(NONE);
  });

});

describe('a fence, and what is inside it or beside it', () => {
  it('is not closed by a shorter fence, by the other character, by text after it, or by four spaces', () => {
    const inside = `${body(OTHER)}\n`;
    for (const closer of ['```', '~~~~', '``` x', '    ````']) {
      const message = `\`\`\`\`json\n${inside}${closer}\n${body()}\n\`\`\`\``;
      expect(whatOf(read(message))[0], closer).toMatch(/not JSON/);
    }
  });

  it('is not closed by a fence that has text after it, even as long as the opening one', () => {
    expect(whatOf(read(`\`\`\`json\n${body(OTHER)}\n\`\`\` x\n${body()}\n\`\`\``))[0]).toMatch(/not JSON/);
  });

  it('leaves a quoted example inside a longer fence alone, and reads the block that is after it', () => {
    const example = `\`\`\`\`markdown\nLike this:\n\`\`\`json\n${body(OTHER)}\n\`\`\`\n\`\`\`\``;
    expect(read(`${example}\n\n\`\`\`json\n${body()}\n\`\`\``)).toEqual({ problems: [], value: REAL });
  });

  it('counts two blocks that are not nested, in either kind of fence', () => {
    expect(whatOf(read(`\`\`\`json\n${body()}\n\`\`\`\n~~~json\n${body()}\n~~~`))).toEqual([expect.stringMatching(/has 2/)]);
  });
});

describe('a fence that never closes', () => {
  const never = [expect.stringMatching(/a fence that never closes, from line 3/)];

  it('is refused by name, with the json block that it opens, or with another that came before', () => {
    expect(whatOf(read(`Done.\n\n\`\`\`json\n${body()}\n`))).toEqual(never);
    expect(whatOf(read(`\`\`\`json\n${body()}\n\`\`\`\n\`\`\`bash\nnpm test\n`))).toEqual([expect.stringMatching(/never closes, from line 4/)]);
  });

  it('is refused when the closing is shorter than the opening', () => {
    expect(whatOf(read(`x\n\n\`\`\`\`json\n${body()}\n\`\`\`\n`))).toEqual(never);
  });
});
