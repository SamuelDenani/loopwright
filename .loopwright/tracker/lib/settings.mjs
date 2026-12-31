import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from 'yaml';
import { TrackerError } from './errors.mjs';

export const PROVIDERS = ['github', 'agentask'];
export const DEFAULT_URL = 'http://localhost:47291';
const USER_FILE = '~/.loopwright/config.yml';
const PROJECT_FILE = '.loopwright/config.json';
const MAPPINGS = ['tracker', 'tracker.agentask'];

const isMap = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

// A value that sits where a mapping is expected is a leaf like any other, and fails the check on its key.
const leaves = (map, prefix = '') => Object.entries(map).flatMap(([key, value]) =>
  (isMap(value) ? leaves(value, `${prefix}${key}.`) : [[`${prefix}${key}`, value]]));

const checkProvider = (file, key, value) => (PROVIDERS.includes(value) ? [] : [`${file}: "${key}" must be ${PROVIDERS.join(' or ')}, not ${JSON.stringify(value)}`]);

const checkUrl = (file, key, value) => (URL.canParse(value) && /^https?:$/.test(new URL(value).protocol)
  ? []
  : [`${file}: "${key}" must be an http or https URL, not ${JSON.stringify(value)}`]);

const CHECKS = { 'tracker.provider': checkProvider, 'tracker.agentask.url': checkUrl };
const misplaced = (key) => (/^tracker\.(agentask(\.|$)|url$)/.test(key)
  ? `${PROJECT_FILE}: "${key}" belongs in ${USER_FILE} as tracker.agentask.url, not in the repo`
  : null);
const none = () => null;

function check(file, doc, accepted, wrongPlace) {
  if (doc === undefined || doc === null) return [];
  if (!isMap(doc)) return [`${file}: the file must be a mapping`];
  return leaves(doc).flatMap(([key, value]) => {
    if (MAPPINGS.includes(key)) return [`${file}: "${key}" must be a mapping`];
    if (!accepted.includes(key)) return [wrongPlace(key) ?? `${file}: unknown key "${key}" (accepted: ${accepted.join(', ')})`];
    return CHECKS[key](file, key, value);
  });
}

// The other top-level keys of config.json belong to the gate; only `tracker` is looked at here.
const checkProject = (project) => {
  if (!isMap(project)) return check(PROJECT_FILE, project, [], none);
  return 'tracker' in project ? check(PROJECT_FILE, { tracker: project.tracker }, ['tracker.provider'], misplaced) : [];
};

// Pure: the two parsed files and the --tracker flag in, the decision out. Both files are checked even when the flag decides.
export function resolveSettings({ user, project, flag } = {}) {
  const problems = [...check(USER_FILE, user, ['tracker.provider', 'tracker.agentask.url'], none), ...checkProject(project)];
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
