import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const SCRIPTS = resolve(import.meta.dirname, '..', '..', 'scripts');
const TRACKER = resolve(import.meta.dirname, '..', '..', 'tracker');

// A line that imports from tracker/, or names a path into it.
const reachesTracker = (line) => /(?:^|[\s'"`/(])tracker\//.test(line) || /\bimport\b.*\btracker\b/.test(line);

// A line that imports from loop/, or names a path into it.
const reachesLoop = (line) => /(?:^|[\s'"`(])loop\/|\/loop(?:\/|['"`]|$)/.test(line);

const walk = (dir) => readdirSync(dir, { withFileTypes: true })
  .flatMap((entry) => (entry.isDirectory() ? walk(join(dir, entry.name)) : [join(dir, entry.name)]));

// The lines of every file under `dir` that `matches`, as file:line.
const hitsUnder = (dir, matches) => {
  const files = walk(dir);
  expect(files.length).toBeGreaterThan(10);
  return files.flatMap((file) => readFileSync(file, 'utf8').split('\n')
    .map((text, index) => ({ file, line: index + 1, text }))
    .filter(({ text }) => matches(text)));
};

describe('the one-way dependency', () => {
  it('the detector catches imports and paths that point into tracker/', () => {
    const bad = [
      "import { which } from '../../tracker/cli.mjs';",
      "const m = await import('../tracker/lib/settings.mjs');",
      "import x from 'tracker/cli.mjs'",
      "const p = join(root, '.loopwright/tracker/cli.mjs');",
      'import tracker from "./tracker.mjs";',
    ];
    bad.forEach((line) => expect(reachesTracker(line), line).toBe(true));
    const fine = ["import { join } from 'node:path';", 'const retracker = 1;', "import { x } from './lib/shell.mjs';"];
    fine.forEach((line) => expect(reachesTracker(line), line).toBe(false));
  });

  it('nothing under .loopwright/scripts/ imports from, or names a path into, tracker/', () => {
    expect(hitsUnder(SCRIPTS, reachesTracker)).toEqual([]);
  });

  it('nor does anything under .loopwright/tracker/ reach into loop/, which may use it but not the other way round', () => {
    ["import { x } from '../../loop/lib/a.mjs';", "const p = '.loopwright/loop/cli.mjs';", "import { x } from '../loop';", 'const y = await import("../../loop")'].forEach((line) => expect(reachesLoop(line), line).toBe(true));
    ["import { join } from 'node:path';", 'const noloop = 1;', "const word = 'loop';", "import { x } from './loops.mjs';"].forEach((line) => expect(reachesLoop(line), line).toBe(false));
    expect(hitsUnder(TRACKER, reachesLoop)).toEqual([]);
  });
});
