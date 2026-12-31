import { describe, it, expect } from 'vitest';
import { makeRepo, callLoop } from './support.mjs';
import vitest from '../../scripts/adapters/vitest.mjs';
import jest from '../../scripts/adapters/jest.mjs';

const commandsWith = (files) => callLoop(['commands'], { root: makeRepo(files) });
const withCollectors = (collectors) => commandsWith({ '.loopwright/config.json': { collectors } });

describe('loop commands, in a repo with the gate', () => {
  it.each([['vitest', vitest], ['jest', jest]])('prints the command of the %s adapter', async (adapter, { defaultCommand }) => {
    const result = await withCollectors({ tests: { adapter } });
    expect(result.code).toBe(0);
    expect(result.out.split('\n')).toContain(`- tests: ${defaultCommand}`);
  });

  it('prints the override of the config, and where it runs', async () => {
    const { out } = await withCollectors({ tests: { adapter: 'vitest', command: 'vitest run --coverage', cwd: 'packages/shop' } });
    expect(out.split('\n')).toContain('- tests: vitest run --coverage (in packages/shop)');
    expect(out).not.toContain(vitest.defaultCommand);
  });

  it('says what the gate does not measure', async () => {
    const { out } = await withCollectors({ typecheck: { adapter: 'unconfigured' }, lint: { adapter: 'eslint' }, audit: { adapter: 'unconfigured' } });
    expect(out).toMatch(/^Not configured: typecheck, audit$/m);
    expect(out).not.toMatch(/^- (?:typecheck|audit)/m);
  });

  it('could not run when the config names an adapter that does not exist', async () => {
    expect(await withCollectors({ tests: { adapter: 'mocha' } })).toEqual({
      code: 2,
      out: 'loop commands could not run: unknown adapter "mocha" for collector "tests"',
    });
  });
});

describe('loop commands, in a repo with no gate', () => {
  it('prints what the person gave, and that there is no verdict', async () => {
    const { code, out } = await commandsWith({ '.loopwright/map.yml': 'version: 1\ncommands: { test: go test ./... }\n' });
    expect(code).toBe(0);
    expect(out).toMatch(/no gate/);
    expect(out.split('\n')).toContain('- test: go test ./...');
  });

  it('says so when nobody gave any', async () => {
    const { code, out } = await commandsWith({});
    expect(code).toBe(0);
    expect(out).toMatch(/none are known/i);
  });
});
