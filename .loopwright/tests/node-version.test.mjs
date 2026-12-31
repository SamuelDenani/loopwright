/** The workflow calls the script before and after `setup-node`; so do these tests. */
import { describe, it, expect, beforeEach } from 'vitest';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const REPO = resolve(import.meta.dirname, '../..');

let host;
let output;

function script(...args) {
  const path = join(host, '.loopwright/scripts/node-version.mjs');
  return spawnSync(process.execPath, [path, ...args], { cwd: host, env: { ...process.env, GITHUB_OUTPUT: output }, encoding: 'utf8' });
}

/** What the step hands to `setup-node`, given the files of a host. */
function chosen(files) {
  for (const [name, content] of Object.entries(files)) {
    writeFileSync(join(host, name), typeof content === 'string' ? content : JSON.stringify(content));
  }
  const { status, stdout, stderr } = script();
  expect(status, stderr).toBe(0);
  return { output: readFileSync(output, 'utf8'), log: stdout };
}

beforeEach(() => {
  host = mkdtempSync(join(tmpdir(), 'lw-node-'));
  output = join(host, 'github-output');
  mkdirSync(join(host, '.loopwright'));
  for (const name of ['scripts', 'package.json']) {
    cpSync(join(REPO, '.loopwright', name), join(host, '.loopwright', name), { recursive: true });
  }
});

const engines = (node) => ({ engines: { node } });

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
    expect(chosen(files).output).toBe(`version=${version}\n`);
  });

  it('prefers .nvmrc, then .node-version, then package.json, and says which it took', () => {
    const files = { '.nvmrc': '23', '.node-version': '24', 'package.json': engines('>=25') };
    expect(chosen(files)).toMatchObject({ output: 'version=23\n', log: expect.stringMatching(/Node 23.*\.nvmrc/) });
  });

  it('goes past a file that names no version', () => {
    expect(chosen({ '.nvmrc': '\n', '.node-version': '24' }).output).toBe('version=24\n');
  });

  it.each([
    ['nothing', {}],
    ['a package.json without a version', { 'package.json': { name: 'host' } }],
    ['another runtime', { 'package.json': { devEngines: { runtime: { name: 'bun', version: '1' } } } }],
  ])('is 22 when the project declares %s', (_, files) => {
    const { output: written, log } = chosen(files);
    expect(written).toBe('version=22\n');
    expect(log).toMatch(/declares none/);
  });

  it('is only printed outside Actions', () => {
    output = '';
    writeFileSync(join(host, '.nvmrc'), '24');
    expect(script()).toMatchObject({ status: 0, stdout: expect.stringMatching(/Node 24/) });
  });
});

describe('the Node version that was set up', () => {
  const wants = (minimum) => writeFileSync(join(host, '.loopwright/package.json'), JSON.stringify(engines(`>=${minimum}`)));

  it('is accepted from the minimum up', () => {
    const [major, minor] = process.versions.node.split('.');
    wants(`${major}.${minor}`);
    expect(script('--check').status).toBe(0);
  });

  it('is refused below what the engine needs, naming the version, the file and the minimum', () => {
    writeFileSync(join(host, '.nvmrc'), '18');
    wants('99.11');
    const { status, stderr } = script('--check');
    expect(status).toBe(1);
    for (const part of ['99.11', process.versions.node, '.nvmrc']) expect(stderr).toContain(part);
  });
});

describe('quality-gate.yml', () => {
  it('asks the project before setting Node up, and checks the answer after', () => {
    const workflow = readFileSync(join(REPO, '.github/workflows/quality-gate.yml'), 'utf8');
    const steps = ['scripts/node-version.mjs\n', 'node-version: ${{ steps.node.outputs.version }}', 'scripts/node-version.mjs --check\n', 'npm ci\n'];
    const positions = steps.map((step) => workflow.indexOf(step));
    expect(positions).not.toContain(-1);
    expect(positions).toEqual([...positions].sort((a, b) => a - b));
    expect(existsSync(join(REPO, '.loopwright/scripts/node-version.mjs'))).toBe(true);
  });
});
