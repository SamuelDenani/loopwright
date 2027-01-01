import { describe, it, expect, beforeEach } from 'vitest';
import { spawnSync } from 'node:child_process';
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join, resolve } from 'node:path';

const SETUP = resolve(import.meta.dirname, '../../setup.sh');
const GH = `#!/usr/bin/env bash
echo "$*" >> "$OUT/gh-calls"
case "$*" in
  *defaultBranchRef*) echo main ;;
  "variable list"*) [ "\${REVIEW:-}" != refused ] || exit 1; echo "\${REVIEW:-}" ;;
  "secret list"*) echo "\${SECRET:-}" ;;
  "label create"*) echo "$*" >> "$OUT/labels" ;;
  *protection*) [ -z "\${REFUSE:-}" ] || { echo "Upgrade to GitHub Pro (HTTP 403)" >&2; exit 1; }; cat > "$OUT/protection" ;;
esac
`;

let out;

function setup(config, extraEnv = {}) {
  if (config) writeFileSync(join(out, '.loopwright/config.json'), JSON.stringify(config));
  const env = { ...process.env, OUT: out, PATH: [join(out, 'bin'), process.env.PATH].join(delimiter), GH_REPO: 'up/stream', ...extraEnv };
  return spawnSync('bash', [SETUP], { cwd: out, env, encoding: 'utf8' });
}

const requiredChecks = () => JSON.parse(readFileSync(join(out, 'protection'), 'utf8')).required_status_checks.contexts;

beforeEach(() => {
  out = mkdtempSync(join(tmpdir(), 'lw-setup-'));
  spawnSync('git', ['init', '-q', out]);
  spawnSync('git', ['-C', out, 'remote', 'add', 'origin', 'git@github.com:owner/repo.git']);
  spawnSync('git', ['-C', out, 'remote', 'add', 'upstream', 'git@github.com:up/stream.git']);
  mkdirSync(join(out, 'bin'));
  cpSync(resolve(import.meta.dirname, '../scripts'), join(out, '.loopwright/scripts'), { recursive: true });
  mkdirSync(join(out, '.githooks'));
  writeFileSync(join(out, '.loopwright/baseline.json'), '{}');
  writeFileSync(join(out, 'bin/gh'), GH);
  chmodSync(join(out, 'bin/gh'), 0o755);
});

describe('setup.sh', () => {
  it.each([
    ['CI', 'an older config', {}, 'Quality gate'],
    ['CI', 'verdict.ci "default-branch"', { verdict: { ci: 'default-branch' } }, 'Quality gate'],
    ['local', 'verdict.ci "on-request"', { verdict: { ci: 'on-request' } }, 'Quality gate (local)'],
  ])('protects the default branch with the %s verdict under %s', (_, __, config, expected) => {
    const result = setup(config);
    expect(result.status, result.stderr).toBe(0);
    expect(requiredChecks()).toEqual([expected]);
  });

  it('creates the label that asks CI for a verdict', () => {
    setup({});
    expect(readFileSync(join(out, 'labels'), 'utf8')).toContain('run-gate');
  });

  it('turns the hooks on, and keeps the ones the project already has', () => {
    const hooksPath = () => spawnSync('git', ['-C', out, 'config', '--local', 'core.hooksPath'], { encoding: 'utf8' }).stdout.trim();
    expect(setup({}).stdout).toMatch(/hooks ok/);
    expect(hooksPath()).toBe('.githooks');
    spawnSync('git', ['-C', out, 'config', 'core.hooksPath', '.husky']);
    expect(setup({}).stdout).toMatch(/not active/);
    expect(hooksPath()).toBe('.husky');
  });

  it('does not ask for the review secret while the review is off, and says how to turn it on', () => {
    const { status, stdout } = setup({});
    expect(status).toBe(0);
    expect(stdout).toMatch(/review off/);
    expect(stdout).toContain('gh variable set CLAUDE_REVIEW --repo owner/repo --body on');
    expect(stdout).not.toMatch(/MISSING/);
  });

  it('asks for the secret when the review is on and has none', () => {
    expect(setup({}, { REVIEW: 'on' }).stdout).toMatch(/secret MISSING: CLAUDE_CODE_OAUTH_TOKEN/);
    const complete = setup({}, { REVIEW: 'ON', SECRET: 'CLAUDE_CODE_OAUTH_TOKEN' }).stdout;
    expect(complete).toMatch(/review on/);
    expect(complete).not.toMatch(/secret MISSING/);
  });

  it('does not call the review off when it cannot tell, or when an old workflow ignores the switch', () => {
    expect(setup({}, { REVIEW: 'refused' }).stdout).toMatch(/review unknown/);
    mkdirSync(join(out, '.github/workflows'), { recursive: true });
    writeFileSync(join(out, '.github/workflows/claude-code-review.yml'), 'on: pull_request\n');
    expect(setup({}).stdout).toMatch(/review on/);
  });

  it('finishes and says what is missing when the plan has no branch protection', () => {
    const result = setup({}, { REFUSE: '1' });
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toMatch(/protection MISSING/);
    expect(result.stdout).toMatch(/Done\./);
    expect(existsSync(join(out, 'protection'))).toBe(false);
  });
});

describe('setup.sh names the repository of origin', () => {
  const calls = () => readFileSync(join(out, 'gh-calls'), 'utf8').trim().split('\n').filter((call) => !call.startsWith('auth status'));
  const named = (call) => /--repo owner\/repo|repos\/owner\/repo\/|repo view owner\/repo/.test(call);

  it.each([
    ['the review-on path', { REVIEW: 'on' }],
    ['the branch-protection path', {}],
  ])('in every gh call on %s', (_, env) => {
    const result = setup({}, env);
    expect(result.status, result.stderr).toBe(0);
    const all = calls();
    expect(all.length).toBeGreaterThan(5);
    expect(all.filter((call) => !named(call))).toEqual([]);
    expect(all.filter((call) => call.includes('up/stream'))).toEqual([]);
  });

  it('stops and says how to add one when the clone has no origin', () => {
    spawnSync('git', ['-C', out, 'remote', 'remove', 'origin']);
    const result = setup({});
    expect(result.status).toBe(1);
    expect(result.stdout + result.stderr).toContain('git remote add origin');
    expect(existsSync(join(out, 'protection'))).toBe(false);
  });
});

describe('setup.sh in a repo with no gate', () => {
  it('with no config creates the labels and stops, saying that there is no gate', () => {
    const result = setup(null);
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toMatch(/no gate/);
    const labels = readFileSync(join(out, 'labels'), 'utf8');
    expect(labels).toContain('rfc');
    expect(labels).toContain('task');
    expect(labels).not.toContain('run-gate');
    expect(existsSync(join(out, 'protection'))).toBe(false);
    expect(spawnSync('git', ['-C', out, 'config', '--local', 'core.hooksPath'], { encoding: 'utf8' }).stdout).toBe('');
    expect(result.stdout).not.toMatch(/review|baseline/);
  });
});
