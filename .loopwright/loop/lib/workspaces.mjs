/**
 * The packages of a repo. A workspace file that lists them wins. Without one,
 * a manifest of any common language up to three levels down is a package.
 * The root is never a package: it holds the rest. The mechanism is AIPe's
 * (read the manifests, expand the patterns); only the members are read from
 * go.work and Cargo.toml, with a small reader and no parser.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join, posix } from 'node:path';
import { readJson, readYaml } from './files.mjs';
import { isManifest, isSample } from './languages.mjs';

const MAX_DEPTH = 3;
const quoted = /"([^"]*)"|'([^']*)'|`([^`]*)`/g;
const text = (root, name) => (existsSync(join(root, name)) ? readFileSync(join(root, name), 'utf8') : null);

/** The `use` paths of a go.work, alone or in a block, without comments or quotes. */
export function goWorkUses(source) {
  const bare = source.replace(/\/\/.*$/gm, '');
  const blocks = [...bare.matchAll(/^\s*use\s*\(([^)]*)\)/gm)].flatMap(([, block]) => block.split('\n'));
  const singles = [...bare.matchAll(/^\s*use\s+([^\s(].*)$/gm)].map(([, one]) => one);
  return [...blocks, ...singles].map((line) => line.trim().replace(/^["'`]|["'`]$/g, '')).filter(Boolean);
}

/** `members` and `exclude` of the `[workspace]` table of a Cargo.toml. */
export function cargoWorkspace(source) {
  const table = /^\[workspace\]\s*$([\s\S]*?)(?=^\[|(?![\s\S]))/m.exec(source.replace(/#.*$/gm, ''))?.[1] ?? '';
  const list = (key) => {
    const body = new RegExp(`^\\s*${key}\\s*=\\s*\\[([^\\]]*)\\]`, 'm').exec(table)?.[1] ?? '';
    return [...body.matchAll(quoted)].map(([, double, single]) => double ?? single);
  };
  return { members: list('members'), exclude: list('exclude') };
}

/** `{ manifest, include, exclude }` for each workspace file that the root has. */
function declarations(root) {
  const found = [];
  const pkg = readJson(join(root, 'package.json'));
  const npm = Array.isArray(pkg?.workspaces) ? pkg.workspaces : pkg?.workspaces?.packages;
  const pnpm = readYaml(join(root, 'pnpm-workspace.yaml'))?.packages;
  for (const list of [npm, pnpm].filter(Array.isArray)) {
    const patterns = list.filter((entry) => typeof entry === 'string');
    found.push({ manifest: 'package.json', include: patterns.filter((p) => !p.startsWith('!')), exclude: patterns.filter((p) => p.startsWith('!')).map((p) => p.slice(1)) });
  }
  const goWork = text(root, 'go.work');
  if (goWork !== null) found.push({ manifest: 'go.mod', include: goWorkUses(goWork), exclude: [] });
  const cargo = text(root, 'Cargo.toml');
  if (cargo !== null) {
    const { members, exclude } = cargoWorkspace(cargo);
    found.push({ manifest: 'Cargo.toml', include: members, exclude });
  }
  return found;
}

const escape = (part) => part.replace(/[.+^${}()|[\]\\?]/g, '\\$&');

/** `packages/*` is one level, `packages/**` is any depth, anything else is the folder itself. */
function patternRegex(pattern) {
  const body = pattern.replace(/^\.\//, '').replace(/\/+$/, '');
  const source = body.split('**').map((part) => part.split('*').map(escape).join('[^/]*')).join('.*');
  return new RegExp(`^${source}$`);
}

const dirsWith = (files, manifest) => files.filter((file) => posix.basename(file) === manifest).map((file) => posix.dirname(file)).filter((dir) => dir !== '.');

/** Only a folder that holds a manifest is a member: `packages/*` over a folder of notes is nothing. */
function members(files, { manifest, include, exclude }) {
  const included = include.map(patternRegex);
  const excluded = exclude.map(patternRegex);
  return dirsWith(files, manifest).filter((dir) => included.some((re) => re.test(dir)) && !excluded.some((re) => re.test(dir)));
}

/** Manifests of any language, one to three folders down, in no sample folder. */
function nested(files) {
  return files
    .filter((file) => isManifest(file) && !isSample(file) && file.split('/').length - 1 <= MAX_DEPTH)
    .map((file) => posix.dirname(file))
    .filter((dir) => dir !== '.');
}

/** The outermost of the folders, and a note for each one that went into another. */
function outermost(dirs) {
  const sorted = [...new Set(dirs)].sort();
  const kept = [];
  const notes = [];
  for (const dir of sorted) {
    const outer = kept.find((other) => dir.startsWith(`${other}/`));
    if (outer) notes.push(`${dir} is a package inside ${outer}, so it is part of ${outer}.`);
    else kept.push(dir);
  }
  return { dirs: kept, notes };
}

/**
 * `{ dirs, notes, declared }`: the package folders of the repo, none inside
 * another, and whether a workspace file named them. `files` are the tracked
 * ones worth reading.
 */
export function packageDirs(root, files) {
  const named = declarations(root).flatMap((declaration) => members(files, declaration));
  return { ...outermost(named.length > 0 ? named : nested(files)), declared: named.length > 0 };
}
