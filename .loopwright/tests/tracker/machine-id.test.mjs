import { afterEach, describe, it, expect } from 'vitest';
import { execFile } from 'node:child_process';
import { mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { holderName, holderOf } from '../../tracker/lib/holder.mjs';
import { machineId } from '../../tracker/lib/machine-id.mjs';
import { boardCtx } from './board-ctx.mjs';
import { cleanup, makeCtx } from './ctx.mjs';

afterEach(cleanup);
const fileOf = (home) => join(home, '.loopwright', 'tracker', 'machine-id');
const MODULE = pathToFileURL(join(import.meta.dirname, '..', '..', 'tracker', 'lib', 'machine-id.mjs')).href;

describe('the machine id', () => {
  it('is random hex, made once and then read, whatever the hostname says', () => {
    const { home } = makeCtx();
    const id = machineId({ home });
    expect(id).toMatch(/^[0-9a-f]{32}$/);
    expect([readFileSync(fileOf(home), 'utf8').trim(), machineId({ home })]).toEqual([id, id]);
    expect(machineId({ home: makeCtx().home })).not.toBe(id);
  });

  it('is one id when several commands make it at the same moment', async () => {
    const { home } = makeCtx();
    const script = `import { machineId } from ${JSON.stringify(MODULE)}; process.stdout.write(machineId({ home: process.argv[1] }));`;
    const run = () => promisify(execFile)(process.execPath, ['--input-type=module', '-e', script, home]);
    const ids = (await Promise.all(Array.from({ length: 8 }, run))).map((done) => done.stdout);
    expect(new Set(ids).size).toBe(1);
    expect(ids[0]).toBe(readFileSync(fileOf(home), 'utf8').trim());
  });

  it.each([['empty', ''], ['odd', 'not an id\n'], ['too short', 'abc123']])('stops with exit 2, the path and the fix when the file is %s', (_name, text) => {
    const { home } = makeCtx();
    mkdirSync(join(home, '.loopwright', 'tracker'), { recursive: true });
    writeFileSync(fileOf(home), text);
    expect(() => machineId({ home })).toThrow(expect.objectContaining({ code: 2, message: expect.stringContaining(fileOf(home)) }));
    expect(readFileSync(fileOf(home), 'utf8')).toBe(text);
  });

  it('stops with exit 2 and the path when it cannot be written', () => {
    const { home } = makeCtx();
    writeFileSync(join(home, '.loopwright'), 'a file where the folder should be');
    expect(() => machineId({ home })).toThrow(expect.objectContaining({ code: 2, message: expect.stringContaining(fileOf(home)) }));
  });

  it('is what the name of the holder is made of, and the name does not depend on the hostname', async () => {
    const board = await boardCtx();
    const name = holderName(board.ctx);
    const id = readFileSync(fileOf(board.ctx.home), 'utf8').trim();
    const common = realpathSync(join(board.ctx.root, '.git'));
    expect(name).toBe(holderOf('o/r', id, common));
    writeFileSync(fileOf(board.ctx.home), `${'0'.repeat(32)}\n`);
    expect(holderName(board.ctx)).not.toBe(name);
  });
});
