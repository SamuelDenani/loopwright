import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from 'yaml';
import { TrackerError } from './errors.mjs';

export const PROVIDERS = ['github', 'agentask'];
export const DEFAULT_URL = 'http://localhost:47291';
const USER_FILE = '~/.loopwright/config.yml';
const PROJECT_FILE = '.loopwright/config.json';

const isMap = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

const checkProvider = (file, key, value) => (PROVIDERS.includes(value) ? [] : [`${file}: "${key}" must be ${PROVIDERS.join(' or ')}, not ${JSON.stringify(value)}`]);

const checkUrl = (file, key, value) => (typeof value === 'string' && URL.canParse(value) && /^https?:$/.test(new URL(value).protocol)
  ? []
  : [`${file}: "${key}" must be an http or https URL, not ${JSON.stringify(value)}`]);

// The keys each file accepts: a mapping is a tree to walk, a function checks the value of a key.
const USER_TREE = { tracker: { provider: checkProvider, agentask: { url: checkUrl } } };
const PROJECT_TREE = { tracker: { provider: checkProvider } };

const accepted = (tree, prefix = '') => Object.entries(tree).flatMap(([key, rule]) => (typeof rule === 'function' ? [`${prefix}${key}`] : accepted(rule, `${prefix}${key}.`)));
const nested = (parts) => parts.reduceRight((inner, part) => (inner ? `${part}: { ${inner} }` : `${part}: ...`), '');
const misplaced = (key) => (/^tracker\.(agentask(\.|$)|url$)/.test(key)
  ? `${PROJECT_FILE}: "${key}" belongs in ${USER_FILE} (as tracker.agentask.url), not in the repo`
  : null);
const none = () => null;

// Walks the real structure, so a key written with a dot in it can never pass for a nested one.
function walk(file, doc, tree, path, wrongPlace) {
  if (!isMap(doc)) return [`${file}: ${path.length ? `"${path.join('.')}"` : 'the file'} must be a mapping`];
  return Object.entries(doc).flatMap(([key, value]) => {
    const here = [...path, key];
    const name = here.join('.');
    if (key.includes('.')) return [`${file}: "${name}" is one key with a dot in it. Write it nested: ${nested(name.split('.'))}`];
    const rule = Object.hasOwn(tree, key) ? tree[key] : undefined;
    if (rule === undefined) return [wrongPlace(name) ?? `${file}: unknown key "${name}" (accepted: ${accepted(tree).join(', ')})`];
    return typeof rule === 'function' ? rule(file, name, value) : walk(file, value, rule, here, wrongPlace);
  });
}

const check = (file, doc, tree, wrongPlace) => (doc === undefined || doc === null ? [] : walk(file, doc, tree, [], wrongPlace));

// The other top-level keys of config.json belong to the gate; only `tracker` (or a key that tries to be it) is looked at here.
function checkProject(project) {
  if (!isMap(project)) return check(PROJECT_FILE, project, {}, none);
  const mine = Object.entries(project).filter(([key]) => key === 'tracker' || key.startsWith('tracker.'));
  return check(PROJECT_FILE, Object.fromEntries(mine), PROJECT_TREE, misplaced);
}

// Pure: the two parsed files and the --tracker flag in, the decision out. Both files are checked even when the flag decides.
export function resolveSettings({ user, project, flag } = {}) {
  const problems = [...check(USER_FILE, user, USER_TREE, none), ...checkProject(project)];
  if (flag !== undefined && !PROVIDERS.includes(flag)) problems.push(`--tracker: unknown tracker ${JSON.stringify(flag)} (use ${PROVIDERS.join(' or ')})`);
  if (problems.length) throw new TrackerError(problems.join('\n'));
  const candidates = [['flag', flag], ['project', project?.tracker?.provider], ['user', user?.tracker?.provider]];
  const [source, provider] = candidates.find(([, value]) => value) ?? ['default', 'github'];
  return { provider, source, url: user?.tracker?.agentask?.url ?? DEFAULT_URL };
}

function load(path, label, parseText) {
  let text;
  try {
    text = readFileSync(path, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return undefined;
    throw new TrackerError(`${label}: cannot read it (${error.code}). Fix its permissions, or remove it.`);
  }
  try {
    return parseText(text);
  } catch (error) {
    throw new TrackerError(`${label}: cannot parse it (${error.message.split('\n')[0]}). Fix the syntax, or remove the file.`);
  }
}

export const readSettings = ({ home, root }) => ({
  user: load(join(home, '.loopwright', 'config.yml'), USER_FILE, parse),
  project: load(join(root, '.loopwright', 'config.json'), PROJECT_FILE, JSON.parse),
});
