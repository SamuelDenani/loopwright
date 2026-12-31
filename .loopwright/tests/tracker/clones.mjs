// Other checkouts of the repo of a board context: a real `git worktree` of the same clone, and a real second clone.
import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach } from 'vitest';

const made = [];
afterEach(() => made.splice(0).forEach((dir) => rmSync(dir, { recursive: true, force: true })));

const git = (ctx, cwd, ...args) => {
  const result = ctx.exec('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...args], { cwd });
  if (result.status !== 0) throw new Error(`git ${args.join(' ')}: ${result.stderr}`);
};

const spare = () => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'tracker-clone-')));
  made.push(dir);
  return join(dir, 'checkout');
};

// The RFC folder is committed first, so the other checkouts carry it as a branch would.
function commitAll({ ctx }) {
  git(ctx, ctx.root, 'add', '-A');
  git(ctx, ctx.root, 'commit', '-q', '-m', 'rfc');
}

export function worktreeCtx(board) {
  commitAll(board);
  const root = spare();
  git(board.ctx, board.ctx.root, 'worktree', 'add', '-q', '-b', 'other', root);
  return { ...board.ctx, root };
}

export function cloneCtx(board, remote = 'https://github.com/o/r.git') {
  commitAll(board);
  const root = spare();
  git(board.ctx, board.ctx.root, 'clone', '-q', board.ctx.root, root);
  git(board.ctx, root, 'remote', 'set-url', 'origin', remote);
  return { ...board.ctx, root };
}
