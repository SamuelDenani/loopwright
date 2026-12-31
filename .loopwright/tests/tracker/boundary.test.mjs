import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const SCRIPTS = resolve(import.meta.dirname, '..', '..', 'scripts');
const TRACKER = resolve(import.meta.dirname, '..', '..', 'tracker');

// A line that imports from tracker/, or names a path into it.
const reachesTracker = (line) => /(?:^|[\s'"`/(])tracker\//.test(line) || /\bimport\b.*\btracker\b/.test(line);

// A line that imports from loop/, or names a path into it.
const reachesLoop = (line) => /(?:^|[\s'"`/(])loop\//.test(line);

const walk = (dir) => readdirSync(dir, { withFileTypes: true })
  .flatMap((entry) => (entry.isDirectory() ? walk(join(dir, entry.name)) : [join(dir, entry.name)]));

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
    const files = walk(SCRIPTS);
    expect(files.length).toBeGreaterThan(10);
    const hits = files.flatMap((file) => readFileSync(file, 'utf8').split('\n')
      .map((line, index) => ({ file, line: index + 1, text: line }))
      .filter(({ text }) => reachesTracker(text)));
    expect(hits).toEqual([]);
  });

  it('nor does anything under .loopwright/tracker/ reach into loop/, which may use it but not the other way round', () => {
    ["import { x } from '../../loop/lib/a.mjs';", "const p = '.loopwright/loop/cli.mjs';"].forEach((line) => expect(reachesLoop(line), line).toBe(true));
    ["import { join } from 'node:path';", 'const noloop = 1;'].forEach((line) => expect(reachesLoop(line), line).toBe(false));
    const files = walk(TRACKER);
    expect(files.length).toBeGreaterThan(10);
    const hits = files.flatMap((file) => readFileSync(file, 'utf8').split('\n')
      .map((line, index) => ({ file, line: index + 1, text: line }))
      .filter(({ text }) => reachesLoop(text)));
    expect(hits).toEqual([]);
  });
});
