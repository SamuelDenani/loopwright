import { describe, it, expect, afterEach } from 'vitest';
import { join } from 'node:path';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { main } from '../../tracker/cli.mjs';
import { makeCtx, cleanup, installCommand, installDataFolder } from './ctx.mjs';

const which = (ctx, ...args) => main(['which', ...args], ctx);
const MARK = (ctx) => join(ctx.home, '.loopwright', 'tracker', 'hint-shown');

// A machine where Agentistics is found: the command in ~/.local/bin and the data folder.
function withAgentistics(options) {
  const ctx = makeCtx(options);
  installCommand(join(ctx.home, '.local', 'bin'));
  installDataFolder(ctx.home);
  return ctx;
}

describe('tracker which', () => {
  afterEach(cleanup);

  it('answers the base default with nothing set, with or without Agentistics', async () => {
    const plain = await which(makeCtx());
    expect(plain).toEqual({ code: 0, out: 'tracker: github (base default)' });
    const installed = await which(withAgentistics());
    expect(installed.out.split('\n')[0]).toBe('tracker: github (base default)');
  });

  it('names the setting that decided', async () => {
    const user = 'tracker:\n  provider: agentask\n';
    const project = { tracker: { provider: 'github' } };
    expect((await which(makeCtx({ user }))).out).toBe('tracker: agentask (user setting)');
    expect((await which(makeCtx({ user, project }))).out).toBe('tracker: github (project setting)');
    expect((await which(makeCtx({ user, project }), '--tracker', 'agentask')).out).toBe('tracker: agentask (--tracker flag)');
    expect((await which(makeCtx({ user }), '--tracker=github')).out).toBe('tracker: github (--tracker flag)');
  });

  it('refuses bad usage and bad settings with exit 2', async () => {
    for (const args of [['--tracker'], ['--nope'], ['extra'], ['--tracker', 'jira']]) {
      expect((await which(makeCtx(), ...args)).code, args.join(' ')).toBe(2);
    }
    const bad = await which(makeCtx({ user: 'gate: 1\n' }), '--tracker', 'github');
    expect(bad.code).toBe(2);
    expect(bad.out).toContain('"gate"');
  });
});

describe('the Agentistics hint', () => {
  afterEach(cleanup);

  it('shows once, says which line to write where, and the tracker stays github', async () => {
    const ctx = withAgentistics();
    const first = await which(ctx);
    expect(first.out.split('\n')[0]).toBe('tracker: github (base default)');
    expect(first.out).toContain('~/.loopwright/config.yml');
    expect(first.out).toContain('tracker:\n  provider: agentask');
    expect(first.out).toContain('workers:\n  provider: agentistics');
    expect(existsSync(MARK(ctx))).toBe(true);
    expect((await which(ctx)).out).toBe('tracker: github (base default)');
  });

  it('is not shown when something is set, and then not remembered either', async () => {
    const ctx = withAgentistics({ user: 'tracker:\n  provider: github\n' });
    expect((await which(ctx)).out).toBe('tracker: github (user setting)');
    expect((await which(withAgentistics(), '--tracker', 'github')).out).toBe('tracker: github (--tracker flag)');
    expect(existsSync(MARK(ctx))).toBe(false);
  });

  it('is not shown with only the command, or on a plain machine', async () => {
    const ctx = makeCtx();
    installCommand(join(ctx.home, '.local', 'bin'));
    expect((await which(ctx)).out).toBe('tracker: github (base default)');
    expect(existsSync(MARK(ctx))).toBe(false);
  });

  it('still answers when the mark cannot be written', async () => {
    const ctx = withAgentistics();
    mkdirSync(join(ctx.home, '.loopwright'), { recursive: true });
    writeFileSync(join(ctx.home, '.loopwright', 'tracker'), 'a file where a folder should be');
    const result = await which(ctx);
    expect(result.code).toBe(0);
    expect(result.out).toContain('provider: agentask');
    expect(result.out).toContain('could not be remembered');
  });
});
