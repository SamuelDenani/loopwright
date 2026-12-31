#!/usr/bin/env node
/**
 * Picks the Node version the gate runs on in CI: the one the project declares,
 * or loopwright's default when it declares none.
 *
 *   node .loopwright/scripts/node-version.mjs           # before setup-node: `version` for it
 *   node .loopwright/scripts/node-version.mjs --check   # after it: is that Node new enough?
 *
 * The check reads the version that was installed and not the one written down:
 * `>=18` is fine when it resolves to 24. It runs on the very Node it may have
 * to refuse, so nothing here can need a recent one, lib/paths.mjs included.
 */
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const DEFAULT = '22';

const readJson = (path) => (existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : {});

/** The version in a file such as .nvmrc, which may carry comments. */
function versionIn(path) {
  if (!existsSync(path)) return '';
  const lines = readFileSync(path, 'utf8').split('\n').map((line) => line.replace(/#.*/, '').trim());
  return (lines.find(Boolean) ?? '').replace(/^v(?=\d)/, '');
}

function versionInPackage(path) {
  const { volta, devEngines, engines } = readJson(path);
  const runtime = [devEngines?.runtime].flat().find((entry) => entry?.name === 'node');
  return volta?.node || runtime?.version || engines?.node;
}

/** The first file of the project that names a Node version. */
export function declaredNode(root) {
  const candidates = [
    ['.nvmrc', versionIn],
    ['.node-version', versionIn],
    ['package.json', versionInPackage],
  ];
  for (const [file, read] of candidates) {
    const version = read(join(root, file));
    if (version) return { version, file };
  }
  return { version: DEFAULT, file: null };
}

/** Why the engine cannot run on `running`, or null when it can. */
export function tooOld(root, running) {
  const [, major, minor] = /(\d+)\.(\d+)/.exec(readJson(join(root, '.loopwright/package.json')).engines.node).map(Number);
  const [runningMajor, runningMinor] = running.split('.').map(Number);
  if (runningMajor > major || (runningMajor === major && runningMinor >= minor)) return null;
  const { version, file } = declaredNode(root);
  return `loopwright needs Node ${major}.${minor} or newer, and this job runs ${running}, because ${file ?? 'loopwright'} asks for ${version}.`;
}

export function main(root, check) {
  if (check) {
    const problem = tooOld(root, process.versions.node);
    if (problem) console.error(`::error::${problem}`);
    return problem ? 1 : 0;
  }
  const { version, file } = declaredNode(root);
  console.log(file ? `Node ${version}, from ${file}` : `Node ${version}, loopwright's default: this project declares none`);
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `version=${version}\n`);
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = main(process.cwd(), process.argv[2] === '--check');
}
