/** Holds the list of spellings to what the analyzer really does with each one. */
import { describe, it, expect } from 'vitest';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { analyzeSources } from '../scripts/lib/analyze-source.mjs';
import { SHORTCUTS } from '../scripts/lib/shortcuts.mjs';

const spellings = (kind) => Object.entries(SHORTCUTS).flatMap(([id, entry]) => entry[kind].map((spelling) => [id, spelling]));

/** What the analyzer counts in a file that holds only this, without the zeros. */
function counted(spelling) {
  const dir = mkdtempSync(join(tmpdir(), 'lw-shortcut-'));
  const file = join(dir, 'a.test.ts');
  writeFileSync(file, `${spelling}\n`);
  const { findings } = analyzeSources([file], dir);
  return Object.fromEntries(Object.entries(findings).map(([id, found]) => [id, found.length]).filter(([, count]) => count > 0));
}

describe('the forbidden shortcuts', () => {
  it('are the integrity metrics, all of them and nothing else', () => {
    const { metrics } = JSON.parse(readFileSync(resolve(import.meta.dirname, '../config.default.json'), 'utf8'));
    const integrity = Object.keys(metrics).filter((id) => id.startsWith('integrity.'));
    expect(Object.keys(SHORTCUTS).map((id) => `integrity.${id}`).sort()).toEqual(integrity.sort());
  });

  it('each have at least one spelling that is measured', () => {
    expect(new Set(spellings('measured').map(([id]) => id)).size).toBe(Object.keys(SHORTCUTS).length);
  });

  it.each(spellings('measured'))('%s counts %s, and nothing else does', (id, spelling) => {
    expect(counted(spelling)).toEqual({ [id]: 1 });
  });

  it.each(spellings('notMeasured'))('%s does not count %s, so it is right to list it apart', (_, spelling) => {
    expect(counted(spelling)).toEqual({});
  });
});
