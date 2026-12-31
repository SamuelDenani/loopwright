import { describe, it, expect } from 'vitest';
import { line } from '../../loop/lib/fields.mjs';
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
    expect(what).toMatch(/has none.*A fence indented by 4 spaces or more is code.*start of the line/);
  });

  it('has no hint when nothing there looks like a json fence', () => {
    const [{ what }] = readAnswer('Done.\n\n    const x = 1;', 'coder').problems;
    expect(what).not.toContain('indented');
  });
});
