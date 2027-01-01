import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from 'yaml';
import { TrackerError } from './errors.mjs';

export const PROVIDERS = ['github', 'agentask'];
export const INTEGRATIONS = ['agentistics', 'none'];
export const WORKERS = ['subagent', 'agentistics'];
export const DEFAULT_URL = 'http://localhost:47291';
const USER_FILE = '~/.loopwright/config.yml';
const PROJECT_FILE = '.loopwright/config.json';

const isMap = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

const oneOf = (words) => (file, key, value) => (words.includes(value) ? [] : [`${file}: "${key}" must be ${words.join(' or ')}, not ${JSON.stringify(value)}`]);
const checkProvider = oneOf(PROVIDERS);
const checkIntegration = oneOf(INTEGRATIONS);
const checkBoolean = (file, key, value) => (typeof value === 'boolean' ? [] : [`${file}: "${key}" must be true or false, not ${JSON.stringify(value)}`]);

const checkUrl = (file, key, value) => (typeof value === 'string' && URL.canParse(value) && /^https?:$/.test(new URL(value).protocol)
  ? []
  : [`${file}: "${key}" must be an http or https URL, not ${JSON.stringify(value)}`]);

// The keys each file accepts: a mapping is a tree to walk, a function checks the value of a key.
const USER_TREE = { tracker: { provider: checkProvider, integration: checkIntegration, issues: checkBoolean, agentask: { url: checkUrl } }, workers: { provider: oneOf(WORKERS) } };
const PROJECT_TREE = { tracker: { provider: checkProvider, integration: checkIntegration, issues: checkBoolean } };

const accepted = (tree, prefix = '') => Object.entries(tree).flatMap(([key, rule]) => (typeof rule === 'function' ? [`${prefix}${key}`] : accepted(rule, `${prefix}${key}.`)));
const nested = (parts) => parts.reduceRight((inner, part) => (inner ? `${part}: { ${inner} }` : `${part}: ...`), '');
const misplaced = (key) => {
  if (/^tracker\.(agentask(\.|$)|url$)/.test(key)) return `${PROJECT_FILE}: "${key}" belongs in ${USER_FILE} (as tracker.agentask.url), not in the repo`;
  if (/^workers(\.|$)/.test(key)) return `${PROJECT_FILE}: "${key}" belongs in ${USER_FILE} (as workers.provider), not in the repo: a cloned repo must not decide to open sessions on somebody's machine`;
  return null;
};
const none = () => null;

// Walks the real structure, so a key written with a dot in it can never pass for a nested one. An unknown key is answered with every key the file takes, by full name.
function check(file, doc, root, wrongPlace) {
  const list = accepted(root).join(', ');
  const walk = (node, tree, path) => {
    if (!isMap(node)) return [`${file}: ${path.length ? `"${path.join('.')}"` : 'the file'} must be a mapping`];
    return Object.entries(node).flatMap(([key, value]) => {
      const here = [...path, key];
      const name = here.join('.');
      const rule = Object.hasOwn(tree, key) ? tree[key] : undefined;
      const elsewhere = rule === undefined ? wrongPlace(name) : null;
      if (elsewhere) return [elsewhere];
      if (key.includes('.')) return [`${file}: "${name}" is one key with a dot in it. Write it nested: ${nested(name.split('.'))}`];
      if (rule === undefined) return [`${file}: unknown key "${name}" (accepted: ${list})`];
      return typeof rule === 'function' ? rule(file, name, value) : walk(value, rule, here);
    });
  };
  return doc === undefined || doc === null ? [] : walk(doc, root, []);
}

// The other top-level keys of config.json belong to the gate; only `tracker` and `workers` (or a key that tries to be one) are looked at here.
function checkProject(project) {
  if (!isMap(project)) return check(PROJECT_FILE, project, {}, none);
  const mine = Object.entries(project).filter(([key]) => /^(tracker|workers)(\.|$)/.test(key));
  return check(PROJECT_FILE, Object.fromEntries(mine), PROJECT_TREE, misplaced);
}

// A file never says the same thing twice (provider and a new key), and never asks for neither tracker.
function conflicts(file, doc) {
  const tracker = isMap(doc) && isMap(doc.tracker) ? doc.tracker : null;
  if (!tracker) return [];
  const out = [];
  for (const key of ['integration', 'issues']) {
    if (Object.hasOwn(tracker, 'provider') && Object.hasOwn(tracker, key)) {
      out.push(`${file}: "tracker.provider" and "tracker.${key}" are both set. Keep one: write integration: agentistics (and issues: false for the board alone), or drop provider`);
    }
  }
  if (tracker.integration === 'none' && tracker.issues === false) {
    out.push(`${file}: "tracker.integration: none" with "tracker.issues: false" asks for no tracker at all. Write integration: agentistics, or set issues: true`);
  }
  return out;
}

// Both files are checked in full whichever setting is asked, so a wrong key is an error either way.
function problemsOf(user, project, flag, option, words) {
  const problems = [...check(USER_FILE, user, USER_TREE, none), ...conflicts(USER_FILE, user), ...checkProject(project), ...conflicts(PROJECT_FILE, project)];
  if (flag !== undefined && !words.includes(flag)) problems.push(`--${option}: unknown ${option} ${JSON.stringify(flag)} (use ${words.join(' or ')})`);
  if (problems.length) throw new TrackerError(problems.join('\n'));
}

const SOURCES = { project: 'project setting', user: 'user setting', session: 'this session was opened by Agentistics', default: 'base default' };
/** Where a setting came from, in words. `option` is the flag that would have decided it, such as "tracker". */
export const sourceLabel = (source, option) => (source === 'flag' ? `--${option} flag` : SOURCES[source]);

const OLD_KEY = { agentask: { integration: 'agentistics', issues: false }, github: { integration: 'none', issues: true } };

// One file's tracker as the pair (integration, issues) it says: `provider` is both keys, and `integration: none` alone is issues on.
function pairOf(doc) {
  const tracker = isMap(doc?.tracker) ? doc.tracker : {};
  if (tracker.provider) return OLD_KEY[tracker.provider];
  return { integration: tracker.integration, issues: tracker.issues ?? (tracker.integration === 'none' ? true : undefined) };
}

// Pure: the two parsed files and the --tracker flag in, the decision out. Both files are checked even when the flag decides.
export function resolveSettings({ user, project, flag } = {}) {
  problemsOf(user, project, flag, 'tracker', PROVIDERS);
  const files = [['project', PROJECT_FILE, pairOf(project)], ['user', USER_FILE, pairOf(user)]];
  const settle = (key, fallback) => {
    const [source, file, pair] = files.find(([, , one]) => one[key] !== undefined) ?? ['default', null, { [key]: fallback }];
    return { value: pair[key], source, file };
  };
  const integration = settle('integration', 'none');
  const issues = settle('issues', true);
  const board = integration.value === 'agentistics';
  if (!board && !issues.value) {
    throw new TrackerError(`${issues.file}: "tracker.issues: false" with no board asks for no tracker at all. Write integration: agentistics, or set issues: true`);
  }
  const url = user?.tracker?.agentask?.url ?? DEFAULT_URL;
  const mirrored = board && issues.value;
  if (flag) return { provider: flag, source: 'flag', url, issues: flag === 'github' || mirrored, board: flag === 'agentask', mirrored: flag === 'agentask' && mirrored };
  return { provider: board ? 'agentask' : 'github', source: (integration.source === 'default' ? issues : integration).source, url, issues: issues.value, board, mirrored };
}

// Only the user file may set it, so the project file has no say and the flag comes first.
export function resolveWorkers({ user, project, flag, managed } = {}) {
  problemsOf(user, project, flag, 'workers', WORKERS);
  const [source, provider] = [['flag', flag], ['user', user?.workers?.provider], ['session', managed?.trim() ? 'agentistics' : undefined]].find(([, value]) => value) ?? ['default', 'subagent'];
  return { provider, source };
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
