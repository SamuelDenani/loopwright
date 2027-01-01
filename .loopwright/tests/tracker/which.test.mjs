import { describe, it, expect, afterEach } from 'vitest';
import { join } from 'node:path';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { main } from '../../tracker/cli.mjs';
import { makeCtx, cleanup, installCommand, installDataFolder } from './ctx.mjs';
import { gitExec } from './fake-git.mjs';

const which = (ctx, ...args) => main(['which', ...args], ctx);
// A clone whose git answers from tables; by default `origin` is `o/r` and the only remote.
const withGit = (ctx, git) => Object.assign(ctx, { exec: gitExec(git) });
const MARK = (ctx) => join(ctx.home, '.loopwright', 'tracker', 'hint-shown');

// A machine where Agentistics is found: the command in ~/.local/bin and the data folder.
function withAgentistics(options) {
  const ctx = withGit(makeCtx(options));
  installCommand(join(ctx.home, '.local', 'bin'));
  installDataFolder(ctx.home);
  return ctx;
}

describe('tracker which', () => {
  afterEach(cleanup);

  it('answers the base default with nothing set, with or without Agentistics', async () => {
    const plain = await which(withGit(makeCtx()));
    expect(plain).toEqual({ code: 0, out: 'tracker: github (base default)\nrepository: o/r' });
    const installed = await which(withAgentistics());
    expect(installed.out.split('\n')[0]).toBe('tracker: github (base default)');
  });

  it('names the setting that decided', async () => {
    const user = 'tracker:\n  provider: agentask\n';
    const project = { tracker: { provider: 'github' } };
    expect((await which(withGit(makeCtx({ user })))).out).toBe('tracker: agentask (user setting)\nrepository: o/r');
    expect((await which(withGit(makeCtx({ user, project })))).out).toBe('tracker: github (project setting)\nrepository: o/r');
    expect((await which(withGit(makeCtx({ user, project })), '--tracker', 'agentask')).out).toBe('tracker: agentask (--tracker flag)\nrepository: o/r');
    expect((await which(withGit(makeCtx({ user })), '--tracker=github')).out).toBe('tracker: github (--tracker flag)\nrepository: o/r');
  });

  it('says both when the board mirrors the issues, and the setting that decided', async () => {
    const both = 'tracker:\n  integration: agentistics\n';
    const mirrored = (source) => `tracker: agentistics board, mirrored in issues (${source})\nrepository: o/r`;
    expect((await which(withGit(makeCtx({ user: both })))).out).toBe(mirrored('user setting'));
    const project = { tracker: { integration: 'agentistics' } };
    expect((await which(withGit(makeCtx({ project })))).out).toBe(mirrored('project setting'));
    expect((await which(withGit(makeCtx({ user: both })), '--tracker', 'agentask')).out).toBe(mirrored('--tracker flag'));
    expect((await which(withGit(makeCtx({ user: `${both}  issues: false\n` })))).out).toBe('tracker: agentask (user setting)\nrepository: o/r');
    expect((await which(withGit(makeCtx({ user: 'tracker:\n  issues: true\n' })))).out).toBe('tracker: github (user setting)\nrepository: o/r');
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

describe('the repository a bare gh means', () => {
  afterEach(cleanup);

  const two = { remotes: { upstream: 'https://github.com/u/r.git', origin: 'https://github.com/o/r.git' } };
  const lines = async (git, env, ...args) => {
    const result = await which(withGit(makeCtx({ env }), git), ...args);
    return [result.code, result.out.split('\n').slice(1)];
  };
  const SET = 'gh repo set-default o/r';

  it('is fine when origin is the default, or the only remote', async () => {
    const config = { 'remote.origin.gh-resolved': 'base' };
    expect(await lines({ ...two, config })).toEqual([0, ['repository: o/r']]);
    expect(await lines()).toEqual([0, ['repository: o/r']]);
    expect(await lines(two, { GH_REPO: 'o/r' })).toEqual([0, ['repository: o/r']]);
  });

  it('refuses when another remote is the default, with the line that fixes it', async () => {
    const base = { 'remote.upstream.gh-resolved': 'base' };
    expect(await lines({ ...two, config: base })).toEqual([1, ['repository: o/r', SET]]);
    expect(await lines(two)).toEqual([1, ['repository: o/r', SET]]);
    expect(await lines({ ...two, config: { 'remote.origin.gh-resolved': 'x/y' } })).toEqual([1, ['repository: o/r', SET]]);
  });

  it('refuses a GH_REPO that is not origin, and says both when both are wrong', async () => {
    const env = { GH_REPO: 'x/y' };
    expect(await lines(undefined, env)).toEqual([1, ['repository: o/r', 'unset GH_REPO']]);
    expect(await lines(two, env)).toEqual([1, ['repository: o/r', 'unset GH_REPO', SET]]);
  });

  it('keeps the repository line whatever the tracker, and exits 3 with no origin', async () => {
    expect(await lines(undefined, {}, '--tracker', 'agentask')).toEqual([0, ['repository: o/r']]);
    const none = await which(withGit(makeCtx(), { remotes: {} }));
    expect(none.code).toBe(3);
    expect(none.out).toContain('git remote add origin');
  });
});

describe('the Agentistics hint', () => {
  afterEach(cleanup);

  it('shows once, says which line to write where, and the tracker stays github', async () => {
    const ctx = withAgentistics();
    const first = await which(ctx);
    expect(first.out.split('\n').slice(0, 3)).toEqual(['tracker: github (base default)', 'repository: o/r', '']);
    expect(first.out).toContain('~/.loopwright/config.yml');
    expect(first.out).toContain('tracker:\n  integration: agentistics');
    expect(first.out).toContain('issues: false');
    expect(first.out).not.toContain('provider: agentask');
    expect(first.out).not.toContain('provider: agentistics');
    expect(first.out).toContain('Sessions that Agentistics opens use workers by themselves');
    expect(first.out).toContain('workers:\n  provider: subagent');
    expect(existsSync(MARK(ctx))).toBe(true);
    expect((await which(ctx)).out).toBe('tracker: github (base default)\nrepository: o/r');
  });

  it('is not shown when something is set, and then not remembered either', async () => {
    const ctx = withAgentistics({ user: 'tracker:\n  provider: github\n' });
    expect((await which(ctx)).out).toBe('tracker: github (user setting)\nrepository: o/r');
    expect((await which(withAgentistics(), '--tracker', 'github')).out).toBe('tracker: github (--tracker flag)\nrepository: o/r');
    expect(existsSync(MARK(ctx))).toBe(false);
    const only = withAgentistics({ user: 'tracker:\n  issues: true\n' });
    expect((await which(only)).out).toBe('tracker: github (user setting)\nrepository: o/r');
    expect(existsSync(MARK(only))).toBe(false);
  });

  it('is not shown with only the command, or on a plain machine', async () => {
    const ctx = withGit(makeCtx());
    installCommand(join(ctx.home, '.local', 'bin'));
    expect((await which(ctx)).out).toBe('tracker: github (base default)\nrepository: o/r');
    expect(existsSync(MARK(ctx))).toBe(false);
  });

  it('still answers when the mark cannot be written', async () => {
    const ctx = withAgentistics();
    mkdirSync(join(ctx.home, '.loopwright'), { recursive: true });
    writeFileSync(join(ctx.home, '.loopwright', 'tracker'), 'a file where a folder should be');
    const result = await which(ctx);
    expect(result.code).toBe(0);
    expect(result.out).toContain('integration: agentistics');
    expect(result.out).toContain('could not be remembered');
  });
});
