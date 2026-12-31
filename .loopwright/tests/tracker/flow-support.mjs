// The three skills followed command by command: a real git repo, the fake board, and the commands that the skills name.
import { expect } from 'vitest';
import { runLoop } from '../../loop/cli.mjs';
import { LOOP_CLI, TRACKER_CLI, callsIn, read } from '../skills-support.mjs';
import { boardCtx } from './board-ctx.mjs';
import { ok } from './fake-gh.mjs';
import { LIST } from './fake-pulls.mjs';

const SKILL = { grill: 'grill-rfc', execute: 'execute-issue', babysit: 'babysit-pr' };
const key = (words) => (['ledger', 'onboard'].includes(words[0]) ? `${words[0]} ${words[1]}` : words[0]);
/** The commands that a skill names, taken from its text: a command that leaves the skill leaves the flow with it. */
const named = (skill, cli) => new Set(callsIn(read(`.claude/skills/${SKILL[skill]}/SKILL.md`), cli).map(({ words }) => key(words)));

const pull = (number, state) => () => ok({ number, merged: true, base: { ref: state.bases[number] }, html_url: `https://github.com/o/r/pull/${number}`, body: '' });

/** A board, a repo on `main` with one commit, and `gh` that knows the three PRs by number once their bases are known. */
export async function scene() {
  const state = { bases: {}, pulls: [] };
  const gh = { ...Object.fromEntries([11, 12, 13].map((number) => [`GET pulls/${number}`, pull(number, state)])), [`GET ${LIST}1`]: () => ok(state.pulls) };
  const board = await boardCtx({ gh });
  board.fake.addSession('sess-1');
  board.ctx.env.AGENTOP_MANAGED_ID = 'sess-1';
  const { ctx } = board;
  const git = (cwd, ...args) => {
    const done = ctx.exec('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...args], { cwd });
    if (done.status !== 0) throw new Error(`git ${args.join(' ')}: ${done.stderr}`);
    return done.stdout.trim();
  };
  git(ctx.root, 'checkout', '-q', '-b', 'main');
  git(ctx.root, 'commit', '-q', '--allow-empty', '-m', 'start');
  const tracker = async (skill, ...args) => {
    expect(named(skill, TRACKER_CLI), `/${SKILL[skill]} names ${args[0]}`).toContain(args[0]);
    return board.run(...args);
  };
  const loop = async (skill, args, body = {}) => {
    expect(named(skill, LOOP_CLI), `/${SKILL[skill]} names ${key(args)}`).toContain(key(args));
    return runLoop(args, { root: ctx.root, home: ctx.home, env: ctx.env, exec: ctx.exec, now: new Date('2026-01-02T00:00:00Z'), stdin: () => JSON.stringify(body) });
  };
  return { board, ctx, state, git, tracker, loop };
}

export const first = (result) => result.out.split('\n')[0];
export const piece = (board, id) => board.fake.book.cards[0].pieces.find((one) => one.id === id);
export const cardStatus = (board) => board.fake.book.cards[0].card.status;
