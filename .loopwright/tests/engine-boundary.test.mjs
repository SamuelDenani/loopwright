/**
 * The engine measures and judges, and knows nothing about who wrote the code
 * (T5). `loop/` may import from `scripts/`, never the other way round.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import ts from 'typescript';

const SCRIPTS = resolve(import.meta.dirname, '../scripts');
const LOOP_IMPORT = /(['"`])(?:[^'"`\n]*\/)?loop\/[^'"`\n]*\1/g;
const LOOP_WORD = /agent|persona|skill/gi;

/** The source without its comments, which may say who reads a report. */
function codeOf(source) {
  const printer = ts.createPrinter({ removeComments: true });
  return printer.printFile(ts.createSourceFile('a.mjs', source, ts.ScriptTarget.ES2022, true, ts.ScriptKind.JS));
}

const crossings = (source) => [...codeOf(source).matchAll(LOOP_IMPORT), ...codeOf(source).matchAll(LOOP_WORD)].map(([text]) => text);

describe('.loopwright/scripts', () => {
  const files = readdirSync(SCRIPTS, { recursive: true }).filter((path) => path.endsWith('.mjs'));

  it('never imports from loop/, nor names an agent, a persona or a skill in code', () => {
    expect(files).toContain('quality-gate.mjs');
    expect(files.flatMap((path) => crossings(readFileSync(join(SCRIPTS, path), 'utf8')).map((text) => `${path}: ${text}`))).toEqual([]);
  });

  it.each([
    ['an import', "import { a } from '../../loop/lib/a.mjs';", 1],
    ['a dynamic import', "await import('../loop/cli.mjs');", 1],
    ['a word in a string', "console.log('tell the agent');", 1],
    ['a word in a name', 'const personaOf = 1;', 1],
    ['a comment', '/** For the agent. */\nconst a = 1; // a skill', 0],
    ['the name of the folder', "const dir = '.loopwright/scripts';", 0],
  ])('would show %s, or let it pass when it is fine', (_, source, count) => {
    expect(crossings(source)).toHaveLength(count);
  });
});
