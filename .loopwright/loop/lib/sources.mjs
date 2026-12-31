/**
 * What counts as source. With a gate, its config says: `sources.roots`,
 * `sources.extensions` and `sources.ignore`. Without one, or with a config that
 * names no root, the file extension says, and the folder rule uses its own
 * list of roots.
 */
import { posix } from 'node:path';
import { isVendored, languageOf } from './languages.mjs';

const WORK_DIRS = ['.loopwright/', '.claude/'];
const under = (file, root) => root === '' || file.startsWith(`${root}/`);
const cleanRoot = (root) => posix.normalize(root).replace(/\/$/, '').replace(/^\.$/, '');

/** The same two shapes as the gate's `sources.ignore`, which it matches on a path that starts with `/`. */
function ignoredBy(file, pattern) {
  const path = `/${file}`;
  if (pattern.endsWith('/**')) return path.includes(`/${pattern.slice(0, -3).replace(/^\*\*\//, '')}/`);
  return path.endsWith(pattern.replace(/^\*\*\//, ''));
}

/**
 * `{ roots, kept, configured }`. `kept` says that a file is worth reading:
 * `.loopwright/`, `.claude/`, vendored folders and what the gate ignores are
 * not, except for a folder that a root names, which is judged from the root
 * down. `configured` says that the gate counts a file as source, and is null
 * when there is no root to say it.
 */
export function sourceRules(config, gate) {
  const roots = gate ? (config.sources.roots ?? []).map(cleanRoot) : [];
  const ignore = gate ? (config.sources.ignore ?? []) : [];
  const extensions = config.sources.extensions ?? [];
  const below = (file) => {
    const root = roots.filter((candidate) => under(file, candidate)).sort((a, b) => b.length - a.length)[0];
    return root === undefined || root === '' ? file : file.slice(root.length + 1);
  };
  const kept = (file) => {
    const rest = below(file);
    return !WORK_DIRS.some((dir) => rest.startsWith(dir)) && !isVendored(rest) && !ignore.some((pattern) => ignoredBy(file, pattern));
  };
  const isSource = (file) => (extensions.length > 0 ? extensions.includes(posix.extname(file)) : languageOf(file) !== null);
  return { roots, kept, configured: roots.length > 0 ? (file) => roots.some((root) => under(file, root)) && isSource(file) : null };
}
