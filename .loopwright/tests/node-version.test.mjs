/** The workflow runs the script before and after `setup-node`. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { declaredNode, main, tooOld } from '../scripts/node-version.mjs';

const REPO = resolve(import.meta.dirname, '../..');
const SCRIPT = join(REPO, '.loopwright/scripts/node-version.mjs');
const engines = (node) => ({ engines: { node } });

let host;

function write(files) {
  for (const [name, content] of Object.entries(files)) {
    writeFileSync(join(host, name), typeof content === 'string' ? content : JSON.stringify(content));
  }
}

beforeEach(() => {
  host = mkdtempSync(join(tmpdir(), 'lw-node-'));
  mkdirSync(join(host, '.loopwright'));
  write({ '.loopwright/package.json': engines('>=20.11') });
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('the Node version the gate runs on', () => {
  it.each([
    ['.nvmrc', { '.nvmrc': '24\n' }, '24'],
    ['.nvmrc with a v and a comment', { '.nvmrc': '# LTS\nv24.1.0 # pinned\n' }, '24.1.0'],
    ['an nvm alias', { '.nvmrc': 'lts/krypton\n' }, 'lts/krypton'],
    ['.node-version', { '.node-version': '24.2.0' }, '24.2.0'],
    ['volta', { 'package.json': { volta: { node: '24.3.0' }, ...engines('>=20') } }, '24.3.0'],
    ['devEngines', { 'package.json': { devEngines: { runtime: { name: 'node', version: '^24' } }, ...engines('>=20') } }, '^24'],
    ['devEngines with several runtimes', { 'package.json': { devEngines: { runtime: [{ name: 'bun', version: '1' }, { name: 'node', version: '24' }] } } }, '24'],
    ['engines', { 'package.json': engines('>=24') }, '>=24'],
  ])('comes from %s', (_, files, version) => {
    write(files);
    expect(declaredNode(host).version).toBe(version);
  });

  it('prefers .nvmrc, then .node-version, then package.json', () => {
    write({ 'package.json': engines('>=25') });
    expect(declaredNode(host).file).toBe('package.json');
    write({ '.node-version': '24' });
    expect(declaredNode(host).file).toBe('.node-version');
    write({ '.nvmrc': '23' });
    expect(declaredNode(host).file).toBe('.nvmrc');
  });

  it('goes past a file that names no version', () => {
    write({ '.nvmrc': '\n', '.node-version': '24' });
    expect(declaredNode(host)).toEqual({ version: '24', file: '.node-version' });
  });

  it.each([
    ['nothing', {}],
    ['a package.json without a version', { 'package.json': { name: 'host' } }],
    ['another runtime', { 'package.json': { devEngines: { runtime: { name: 'bun', version: '1' } } } }],
  ])('is 22 when the project declares %s', (_, files) => {
    write(files);
    expect(declaredNode(host)).toEqual({ version: '22', file: null });
  });
});

describe('the smallest Node the engine runs on', () => {
  it.each(['20.11.0', '20.20.1', '22.0.0', '24.1.0'])('accepts %s', (running) => {
    expect(tooOld(host, running)).toBe(null);
  });

  it.each(['18.20.4', '20.10.0'])('refuses %s, naming it, the file that asked and the minimum', (running) => {
    write({ '.nvmrc': '18' });
    expect(tooOld(host, running)).toMatch(new RegExp(`20\\.11.*${running}.*\\.nvmrc asks for 18`));
  });
});

describe('in the workflow', () => {
  it('hands the version to the next step, and logs where it came from', () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    vi.stubEnv('GITHUB_OUTPUT', join(host, 'output'));
    write({ '.nvmrc': '24' });
    expect(main(host, false)).toBe(0);
    expect(readFileSync(join(host, 'output'), 'utf8')).toBe('version=24\n');
    expect(log).toHaveBeenCalledWith('Node 24, from .nvmrc');
  });

  it('stops the job on a Node that is too old', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(main(host, true)).toBe(0);
    write({ '.loopwright/package.json': engines('>=99.0') });
    expect(main(host, true)).toBe(1);
    expect(error.mock.calls[0][0]).toMatch(/^::error::loopwright needs Node 99\.0/);
  });

  it('runs from the root of the project', () => {
    const { status, stdout } = spawnSync(process.execPath, [SCRIPT], { cwd: host, env: { ...process.env, GITHUB_OUTPUT: '' }, encoding: 'utf8' });
    expect(status).toBe(0);
    expect(stdout).toMatch(/Node 22.*declares none/);
  });

  it('asks before setting Node up, and checks before installing anything', () => {
    const workflow = readFileSync(join(REPO, '.github/workflows/quality-gate.yml'), 'utf8');
    const steps = ['scripts/node-version.mjs\n', 'node-version: ${{ steps.node.outputs.version }}', 'scripts/node-version.mjs --check\n', 'npm ci\n'];
    const positions = steps.map((step) => workflow.indexOf(step));
    expect(positions).not.toContain(-1);
    expect(positions).toEqual([...positions].sort((a, b) => a - b));
  });
});
