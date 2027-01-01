#!/usr/bin/env node
/**
 * Scores a commit on this machine and publishes the verdict on GitHub as the
 * commit status `Quality gate (local)`. It costs no Actions minutes, so a
 * private repo can have a verdict on every push and keep CI for the PRs
 * `verdict.ci` in config.json names.
 *
 *   node .loopwright/scripts/local-gate.mjs     # score HEAD, publish, exit with the verdict
 *   .githooks/pre-push                          # the same on every push, when `verdict.local` is true
 *
 * The status name differs from the CI check on purpose. A local verdict is
 * published with the credentials of whoever wrote the diff, so a reader has to
 * be able to tell it from one a runner reached.
 *
 * Exit codes: 0 = pass, 1 = blocked, 2 = no verdict. On a push, a blocked
 * commit exits 0: the red verdict is published and the push goes through, as
 * it does with CI. Only a push that would leave without a verdict is refused.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { isMain } from './lib/is-main.mjs';
import { CONFIG_PATH, HOST_ROOT, LOOPWRIGHT_DIR, REPORTS_DIR, SCRIPTS_DIR } from './lib/paths.mjs';
import { repoOf } from './lib/repo.mjs';

export const LOCAL_CONTEXT = 'Quality gate (local)';

/**
 * A pre-push hook runs before the commit reaches GitHub, and GitHub refuses a
 * status on a commit it does not have. Pushing the commit here first makes it
 * known without touching a branch or starting a workflow.
 */
const UPLOAD_REF = 'refs/loopwright/gate';

const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'));

/**
 * Git exports GIT_DIR and friends to its hooks. Left in place they reach the
 * host's test suite, where any test that creates a repo would act on this one.
 */
function spawn(command, args, options = {}) {
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([name]) => !/^GIT_(DIR|WORK_TREE|INDEX_FILE|PREFIX)$/.test(name)),
  );
  return spawnSync(command, args, { cwd: HOST_ROOT, encoding: 'utf8', env, ...options });
}

/** Commits a pre-push hook is about to put on a branch. Tags and deletions carry none. */
function branchCommits(stdin) {
  const updates = stdin.split('\n').filter(Boolean).map((line) => line.split(' '));
  return updates
    .filter(([, sha, remoteRef]) => remoteRef.startsWith('refs/heads/') && !/^0+$/.test(sha))
    .map(([, sha]) => sha);
}

function missingEngineDeps() {
  const { dependencies = {} } = readJson(resolve(LOOPWRIGHT_DIR, 'package.json'));
  return Object.keys(dependencies).filter((name) => !existsSync(resolve(LOOPWRIGHT_DIR, 'node_modules', name)));
}

/** Why the working tree cannot stand for the commit being pushed, or null when it can. */
function obstacle(head, commits, run) {
  const missing = missingEngineDeps();
  if (missing.length > 0) {
    return `the engine is not installed (missing: ${missing.join(', ')}). Run: npm ci --prefix .loopwright`;
  }
  if (commits.some((sha) => sha !== head)) {
    return 'the push contains a commit that is not the one checked out. Check that branch out and push it on its own.';
  }
  if (run('git', ['status', '--porcelain']).stdout.trim() !== '') {
    return 'the working tree has uncommitted or untracked files, so it is not what is being pushed. Commit or stash them.';
  }
  return null;
}

/** Runs collectors and gate. Null when they left no report about `head`. */
function score(head, run) {
  // A leftover report must never be read as this run's result. CI starts from
  // an empty directory; so does this.
  rmSync(REPORTS_DIR, { recursive: true, force: true });
  run(process.execPath, [resolve(SCRIPTS_DIR, 'run-report.mjs'), '--all'], { stdio: 'inherit' });
  run(process.execPath, [resolve(SCRIPTS_DIR, 'quality-gate.mjs')], { stdio: 'inherit' });

  const path = resolve(REPORTS_DIR, 'quality-gate.json');
  const report = existsSync(path) ? readJson(path) : null;
  return report?.context?.commit === head ? report : null;
}

function publish(sha, report, remote, run) {
  const { blocking = 0, warning = 0 } = report.counts;
  const repo = repoOf(run, remote);
  if (!repo) return `git cannot resolve the remote "${remote}" to a GitHub repository`;
  const post = () =>
    run('gh', [
      'api', '--method', 'POST', `repos/${repo}/statuses/${sha}`,
      '-f', `state=${report.verdict === 'pass' ? 'success' : 'failure'}`,
      '-f', `context=${LOCAL_CONTEXT}`,
      '-f', `description=${blocking} blocker(s), ${warning} warning(s), scored outside CI`,
    ]);

  if (post().status === 0) return null;
  run('git', ['push', '--quiet', '--no-verify', remote, `+${sha}:${UPLOAD_REF}`]);
  const retry = post();
  return retry.status === 0 ? null : (retry.stderr || String(retry.error ?? 'gh failed')).trim();
}

function refuse(prePush, why) {
  console.error(`local gate: no verdict, ${why}`);
  if (prePush) console.error('local gate: push refused.');
  return 2;
}

export function localGate({ prePush = false, remote = 'origin', stdin = '', run = spawn } = {}) {
  const commits = branchCommits(stdin);
  if (prePush && (commits.length === 0 || readJson(CONFIG_PATH).verdict?.local !== true)) return 0;

  const head = run('git', ['rev-parse', 'HEAD']).stdout.trim();
  const why = obstacle(head, commits, run);
  if (why) return refuse(prePush, why);

  const report = score(head, run);
  if (!report) return refuse(prePush, 'the gate did not finish. Its output is above.');

  const problem = publish(head, report, remote, run);
  if (problem) {
    console.error(`local gate: verdict "${report.verdict}" was not published: ${problem}`);
    console.error('local gate: check `gh auth status`, then run `node .loopwright/scripts/local-gate.mjs`.');
    return prePush ? 0 : 2;
  }
  console.log(`local gate: "${report.verdict}" published on ${head.slice(0, 7)} as "${LOCAL_CONTEXT}".`);
  return prePush || report.verdict === 'pass' ? 0 : 1;
}

if (isMain(import.meta.url)) {
  const prePush = process.argv[2] === '--pre-push';
  process.exitCode = localGate({ prePush, remote: process.argv[3], stdin: prePush ? readFileSync(0, 'utf8') : '' });
}
