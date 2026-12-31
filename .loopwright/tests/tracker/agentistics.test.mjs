import { describe, it, expect, afterEach } from 'vitest';
import { join } from 'node:path';
import { delimiter } from 'node:path';
import { mkdirSync, writeFileSync } from 'node:fs';
import { findAgentistics } from '../../tracker/lib/agentistics.mjs';
import { makeCtx, cleanup, installCommand, installDataFolder } from './ctx.mjs';

const find = (ctx) => findAgentistics(ctx, { systemBins: [] });

describe('findAgentistics', () => {
  afterEach(cleanup);

  it('needs both the command and the data folder', () => {
    const ctx = makeCtx();
    expect(find(ctx)).toBe(false);
    installCommand(join(ctx.home, '.local', 'bin'));
    expect(find(ctx)).toBe(false);
    installDataFolder(ctx.home);
    expect(find(ctx)).toBe(true);
  });

  it('finds the data folder alone as nothing', () => {
    const ctx = makeCtx();
    installDataFolder(ctx.home);
    expect(find(ctx)).toBe(false);
  });

  it('finds the command on the PATH and in the system folders', () => {
    const ctx = makeCtx();
    installDataFolder(ctx.home);
    const bin = join(ctx.home, 'elsewhere');
    installCommand(bin);
    expect(find({ ...ctx, env: { PATH: ['', bin].join(delimiter) } })).toBe(true);
    expect(findAgentistics(ctx, { systemBins: [bin] })).toBe(true);
  });

});

describe('findAgentistics, the data folder', () => {
  afterEach(cleanup);

  it('honours AGENTISTICS_DIR for the data folder', () => {
    const ctx = makeCtx();
    installCommand(join(ctx.home, '.local', 'bin'));
    const dir = join(ctx.home, 'board-data');
    mkdirSync(dir);
    expect(find({ ...ctx, env: { ...ctx.env, AGENTISTICS_DIR: dir } })).toBe(true);
    expect(find({ ...ctx, env: { ...ctx.env, AGENTISTICS_DIR: join(ctx.home, 'missing') } })).toBe(false);
  });

  it('falls back to ~/.agentistics when AGENTISTICS_DIR is empty', () => {
    const ctx = makeCtx({ env: { AGENTISTICS_DIR: '' } });
    installCommand(join(ctx.home, '.local', 'bin'));
    expect(find(ctx)).toBe(false);
    installDataFolder(ctx.home);
    expect(find(ctx)).toBe(true);
  });

  it('ignores a command that is not executable, or a data path that is a file', () => {
    const ctx = makeCtx();
    const bin = join(ctx.home, '.local', 'bin');
    mkdirSync(bin, { recursive: true });
    writeFileSync(join(bin, 'agentop'), 'x');
    writeFileSync(join(ctx.home, '.agentistics'), 'x');
    expect(find(ctx)).toBe(false);
  });
});
