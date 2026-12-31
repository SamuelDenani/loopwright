import { describe, it, expect } from 'vitest';
import { line, statement, words } from '../../loop/lib/fields.mjs';
import { readAnswer } from '../../loop/lib/outcome.mjs';

describe('a line that ends with a line break', () => {
  it.each(['\n', '\r\n', '\r', '\u0085', '\u2028', ' \n\u0085 '])('is trimmed, not refused: %j', (end) => {
    expect(line(`It fails${end}`, 'x')).toEqual({ errors: [], value: 'It fails' });
    expect(line(`${end}It fails`, 'x')).toEqual({ errors: [], value: 'It fails' });
  });

  it('is still refused with a break inside it, and is not a line when it has only breaks', () => {
    expect(line('a\u0085b', 'x').errors).toEqual(['x must be one line']);
    expect(line('\u0085', 'x').errors).toEqual(['x must be text that says something']);
  });
});

describe('a json block that is in a nested list', () => {
  const body = JSON.stringify({ outcome: 'blocked', waitsFor: 'The migration.' });

  it('says that the fence is code from four spaces of indent, and where to put it', () => {
    const [{ what }] = readAnswer(`Done.\n\n- item\n\n    \`\`\`json\n    ${body}\n    \`\`\``, 'coder').problems;
    expect(what).toMatch(/has none.*A fence indented by 4 spaces or more, or by a tab, is code.*start of the line/);
  });

  it.each([['a tab', '\t'], ['a tab after two spaces', '  \t'], ['two tabs', '\t\t']])('says it as well for a fence indented by %s', (_, indent) => {
    const [{ what }] = readAnswer(`Done.\n\n- item\n\n${indent}\`\`\`json\n${indent}${body}\n${indent}\`\`\``, 'coder').problems;
    expect(what).toMatch(/has none.*A fence indented by 4 spaces or more, or by a tab, is code.*start of the line/);
  });

  it('has no hint for a fence indented by one to three spaces, which is a fence', () => {
    const [{ what }] = readAnswer('Done.\n\n   ```json\n   {oops\n   ```', 'coder').problems;
    expect(what).not.toContain('is code');
  });

  it('has no hint when nothing there looks like a json fence', () => {
    const [{ what }] = readAnswer('Done.\n\n    const x = 1;', 'coder').problems;
    expect(what).not.toContain('indented');
  });
});

describe('a statement or a few words needs a letter or a digit, of any alphabet', () => {
  it.each([['statement', statement], ['words', words]])('%s keeps 日本語, Ωμέγα and 123, and refuses 🔥 and an em dash', (_, check) => {
    for (const said of ['日本語', 'Ωμέγα', '123', '...日本語...']) expect(check(said, 'x')).toEqual({ errors: [], value: said });
    for (const said of ['🔥', '—', '🔥 — 🔥']) expect(check(said, 'x').errors).toEqual(['x has no letter or digit: it says nothing']);
  });
});
