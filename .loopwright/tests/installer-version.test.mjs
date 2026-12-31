import { describe, it, expect } from 'vitest';
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const installer = fileURLToPath(new URL('../../install.sh', import.meta.url));
const site = 'https://github.com/SamuelDenani/loopwright/releases';

// A curl that logs what it was asked for. It answers `latest` with the address
// GitHub would redirect to, and a download with a tarball whose own install.sh
// only says that it ran.
const curl = `#!/usr/bin/env bash
url="\${!#}"
echo "$url" >> "$CURL_LOG"
[[ -z "\${CURL_FAILS:-}" || "$url" != *"$CURL_FAILS"* ]] || exit 22
case "$url" in
  */releases/latest) printf '%s' "$LATEST_URL" ;;
  *) cat "$TARBALL" ;;
esac
`;

function install(env = {}, payload = 'echo "payload ran as $LOOPWRIGHT_REF"') {
  const dir = mkdtempSync(join(tmpdir(), 'lw-install-'));
  const host = join(dir, 'host');
  const bin = join(dir, 'bin');
  mkdirSync(join(host, '.git'), { recursive: true });
  mkdirSync(bin);
  mkdirSync(join(dir, 'loopwright-x'));
  writeFileSync(join(host, 'package.json'), '{}');
  writeFileSync(join(dir, 'loopwright-x', 'install.sh'), `${payload}\n`);
  spawnSync('tar', ['-czf', join(dir, 'src.tgz'), '-C', dir, 'loopwright-x']);
  writeFileSync(join(bin, 'curl'), curl);
  chmodSync(join(bin, 'curl'), 0o755);
  const log = join(dir, 'curl.log');
  const base = { ...process.env };
  delete base.LOOPWRIGHT_SOURCE;
  delete base.LOOPWRIGHT_VERSION;
  // Piped in, the way the README runs it.
  const run = spawnSync('bash', [], {
    cwd: host,
    input: readFileSync(installer),
    encoding: 'utf8',
    env: { ...base, PATH: `${bin}:${process.env.PATH}`, CURL_LOG: log, TARBALL: join(dir, 'src.tgz'), LATEST_URL: `${site}/tag/v0.3.0`, ...env },
  });
  const urls = existsSync(log) ? readFileSync(log, 'utf8').trim().split('\n') : [];
  return { status: run.status, out: run.stdout + run.stderr, urls };
}

describe('install.sh picks a version', () => {
  it('installs the latest release, with the installer that release shipped', () => {
    const { status, out, urls } = install();
    expect(status).toBe(0);
    expect(urls.at(-1)).toMatch(/\/refs\/tags\/v0\.3\.0$/);
    expect(out).toContain('payload ran as v0.3.0');
  });

  it('falls back to main, and says so, while there is no release', () => {
    const { status, out, urls } = install({ LATEST_URL: site });
    expect(status).toBe(0);
    expect(urls.at(-1)).toMatch(/\/refs\/heads\/main$/);
    expect(out).toMatch(/no release yet/);
  });

  it.each(['0.2.0', 'v0.2.0'])('pins %s without asking for the latest', (version) => {
    const { urls } = install({ LOOPWRIGHT_VERSION: version });
    expect(urls).toEqual(['https://codeload.github.com/SamuelDenani/loopwright/tar.gz/refs/tags/v0.2.0']);
  });

  it('takes main only when it is asked for', () => {
    const { urls } = install({ LOOPWRIGHT_VERSION: 'main' });
    expect(urls).toEqual(['https://codeload.github.com/SamuelDenani/loopwright/tar.gz/refs/heads/main']);
  });

  it('refuses something that is not a version, before downloading', () => {
    const { status, out, urls } = install({ LOOPWRIGHT_VERSION: '../main' });
    expect(status).toBe(1);
    expect(out).toMatch(/LOOPWRIGHT_VERSION/);
    expect(urls).toEqual([]);
  });

  it('stops when GitHub cannot be reached, instead of installing main', () => {
    const { status, out, urls } = install({ CURL_FAILS: '/releases/latest' });
    expect(status).toBe(1);
    expect(out).toMatch(/could not/);
    expect(urls).toHaveLength(1);
  });

  it('stops when GitHub answers with an address it does not know', () => {
    const { status, urls } = install({ LATEST_URL: 'https://github.com/login' });
    expect(status).toBe(1);
    expect(urls).toHaveLength(1);
  });

  it('stops when the pinned version does not exist, instead of installing main', () => {
    const { status, out, urls } = install({ CURL_FAILS: '/refs/tags/', LOOPWRIGHT_VERSION: '9.9.9' });
    expect(status).toBe(1);
    expect(out).toMatch(/v9\.9\.9/);
    expect(urls).toHaveLength(1);
  });

  it('passes on the failure of the installer it ran', () => {
    expect(install({}, 'exit 7').status).toBe(7);
  });

  it('keeps the rest of the piped script away from the installer it ran', () => {
    expect(install({}, 'read -r line && echo "swallowed $line"; true').out).not.toContain('swallowed');
  });
});
