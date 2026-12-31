#!/usr/bin/env node
/**
 * Points git at .githooks. Git does not clone `core.hooksPath`, so this has to
 * run once in every clone. It is the `prepare` script of the engine, because
 * the local gate needs `npm ci --prefix .loopwright` there anyway.
 *
 * A repo with no config.json has no gate, so there is nothing for the hooks to
 * check, even if it keeps a folder of its own by that name.
 *
 * It never replaces hooks the project already has, and it never fails the
 * install: a tarball or a container build has no repo to configure.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, realpathSync } from 'node:fs';
import { resolve } from 'node:path';
import { isMain } from './lib/is-main.mjs';
import { CONFIG_PATH, HOST_ROOT } from './lib/paths.mjs';

const HOOKS = '.githooks';

function git(...args) {
  const { status, stdout } = spawnSync('git', args, { cwd: HOST_ROOT, encoding: 'utf8' });
  return status === 0 ? stdout.trim() : '';
}

/** The folder of hooks this repo runs today and would stop running, or null. */
function hooksInUse() {
  const configured = git('config', '--type=path', 'core.hooksPath');
  if (configured) return resolve(HOST_ROOT, configured);
  const native = resolve(HOST_ROOT, git('rev-parse', '--git-path', 'hooks'));
  const inNative = existsSync(native) && readdirSync(native).some((name) => !name.endsWith('.sample'));
  return inNative ? native : null;
}

/** Husky keeps the hooks people write one level above the folder git is given. */
function callsOurs(folder) {
  const candidates = [resolve(folder, 'pre-push'), resolve(folder, '../pre-push')];
  return candidates.some((path) => existsSync(path) && readFileSync(path, 'utf8').includes(`${HOOKS}/pre-push`));
}

export function wireHooks() {
  const root = git('rev-parse', '--show-toplevel');
  if (!existsSync(CONFIG_PATH)) return;
  if (!root || realpathSync(root) !== realpathSync(HOST_ROOT) || !existsSync(resolve(HOST_ROOT, HOOKS))) return;

  const inUse = hooksInUse();
  if (inUse === resolve(HOST_ROOT, HOOKS)) return;
  if (inUse) {
    if (callsOurs(inUse)) return;
    console.log(`loopwright: its hooks are not active, because this repo already uses the ones in ${inUse}.`);
    console.log('loopwright: pushes from this clone get no local verdict. To chain them, add to your own hooks:');
    console.log(`  pre-commit:  ${HOOKS}/pre-commit`);
    console.log(`  pre-push:    ${HOOKS}/pre-push "$@"`);
    return;
  }
  git('config', 'core.hooksPath', HOOKS);
  console.log(`loopwright: hooks are on (core.hooksPath -> ${HOOKS}).`);
}

if (isMain(import.meta.url)) wireHooks();
