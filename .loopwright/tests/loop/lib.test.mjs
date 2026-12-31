import { describe, it, expect, beforeEach } from 'vitest';
import { mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readJson, readYaml, writeJson, writeYaml } from '../../loop/lib/files.mjs';
import { gateIsPresent, readConfig } from '../../loop/lib/gate.mjs';
import { refused } from '../../loop/lib/refusal.mjs';
import { writeFiles } from './support.mjs';

let dir;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'lw-lib-'));
});

describe('files', () => {
  const value = { version: 1, never: ['A paid order is never charged twice, whatever the payment provider sends us, and however often it does.'] };

  it.each([['JSON', readJson, writeJson], ['YAML', readYaml, writeYaml]])('reads back the %s it wrote, and leaves nothing else behind', (_, read, write) => {
    const path = join(dir, 'new/folder/file');
    write(path, value);
    write(path, value);
    expect(read(path)).toEqual(value);
    expect(readdirSync(join(dir, 'new/folder'))).toEqual(['file']);
  });

  it('keeps a long sentence on one line of YAML, so that a diff shows one change', () => {
    writeYaml(join(dir, 'map.yml'), value);
    expect(readFileSync(join(dir, 'map.yml'), 'utf8').trim().split('\n')).toHaveLength(3);
  });

  it.each([['JSON', readJson, '{'], ['YAML', readYaml, 'a: [']])('gives null for %s that is not there, and names the file that is broken', (_, read, broken) => {
    const path = join(dir, 'file');
    expect(read(path)).toBeNull();
    writeFileSync(path, broken);
    expect(() => read(path)).toThrow(path);
  });
});

describe('the gate', () => {
  it.each([
    ['no config', undefined, false],
    ['no collectors', {}, false],
    ['every collector unconfigured', { collectors: { lint: { adapter: 'unconfigured' } } }, false],
    ['one collector that measures', { collectors: { lint: { adapter: 'unconfigured' }, tests: { adapter: 'jest' } } }, true],
  ])('with %s: present is %s', (_, config, expected) => {
    if (config) writeFiles(dir, { '.loopwright/config.json': config });
    expect(gateIsPresent(readConfig(dir))).toBe(expected);
  });
});

describe('a refusal', () => {
  it('names every problem at once and exits 1', () => {
    const problems = [{ rule: 'evidence', what: 'src/a.ts:9 does not exist' }, { rule: 'overlap', what: 'cart and checkout' }];
    expect(refused(problems)).toEqual({
      code: 1,
      out: 'REFUSED evidence: src/a.ts:9 does not exist\nREFUSED overlap: cart and checkout',
    });
  });
});
