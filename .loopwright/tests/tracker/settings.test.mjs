import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it, expect, afterEach } from 'vitest';
import { resolveSettings, readSettings } from '../../tracker/lib/settings.mjs';
import { TrackerError } from '../../tracker/lib/errors.mjs';
import { makeCtx, cleanup } from './ctx.mjs';

const prov = (provider) => (provider ? { tracker: { provider } } : undefined);
const failureOf = (fn) => {
  try {
    fn();
  } catch (error) {
    return error;
  }
  return null;
};
const failure = (args) => failureOf(() => resolveSettings(args));

describe('resolveSettings precedence', () => {
  const table = [
    ['nothing set', {}, 'github', 'default'],
    ['user only', { user: prov('agentask') }, 'agentask', 'user'],
    ['project beats user', { user: prov('agentask'), project: prov('github') }, 'github', 'project'],
    ['project alone', { project: prov('agentask') }, 'agentask', 'project'],
    ['flag beats project', { user: prov('github'), project: prov('agentask'), flag: 'github' }, 'github', 'flag'],
    ['flag beats user', { user: prov('agentask'), flag: 'github' }, 'github', 'flag'],
    ['flag alone', { flag: 'agentask' }, 'agentask', 'flag'],
  ];
  it.each(table)('%s', (_name, args, provider, source) => {
    expect(resolveSettings(args)).toMatchObject({ provider, source });
  });

  it('gives the default address, or the one in the user file', () => {
    expect(resolveSettings({}).url).toBe('http://localhost:47291');
    const user = { tracker: { agentask: { url: 'https://board.example:9000' } } };
    expect(resolveSettings({ user }).url).toBe('https://board.example:9000');
  });

  it('ignores the keys of config.json that belong to the gate', () => {
    const project = { limits: { params: { block: 7 } }, verdict: {}, tracker: { provider: 'agentask' } };
    expect(resolveSettings({ project })).toMatchObject({ provider: 'agentask', source: 'project' });
  });

  it('treats an empty tracker-less file as nothing set', () => {
    expect(resolveSettings({ user: null, project: {} }).source).toBe('default');
  });
});

const tr = (tracker) => ({ tracker });
const ANSWERS = (provider, source) => ({ provider, source, url: 'http://localhost:47291' });

describe('resolveSettings issues and board', () => {
  const rows = [
    ['integration none, issues true', tr({ integration: 'none', issues: true }), { issues: true, board: false, mirrored: false }],
    ['integration none, issues unset', tr({ integration: 'none' }), { issues: true, board: false, mirrored: false }],
    ['nothing set', undefined, { issues: true, board: false, mirrored: false }],
    ['integration agentistics, issues true', tr({ integration: 'agentistics', issues: true }), { issues: true, board: true, mirrored: true }],
    ['integration agentistics, issues unset', tr({ integration: 'agentistics' }), { issues: true, board: true, mirrored: true }],
    ['integration agentistics, issues false', tr({ integration: 'agentistics', issues: false }), { issues: false, board: true, mirrored: false }],
  ];
  it.each(rows)('%s', (_name, user, expected) => {
    expect(resolveSettings({ user })).toMatchObject(expected);
  });

  it('refuses issues false with no integration, naming the file and what to write', () => {
    const error = failure({ user: tr({ issues: false }) });
    expect(error).toBeInstanceOf(TrackerError);
    expect(error.code).toBe(2);
    expect(error.message).toContain(YML);
    expect(error.message).toContain('integration: agentistics');
  });

  const pairs = [
    [undefined, undefined, 'github', 'default', true, false],
    [undefined, 'github', 'github', 'project', true, false],
    [undefined, 'agentask', 'agentask', 'project', false, true],
    ['github', undefined, 'github', 'user', true, false],
    ['github', 'github', 'github', 'project', true, false],
    ['github', 'agentask', 'agentask', 'project', false, true],
    ['agentask', undefined, 'agentask', 'user', false, true],
    ['agentask', 'github', 'github', 'project', true, false],
    ['agentask', 'agentask', 'agentask', 'project', false, true],
  ];
  it.each(pairs)('provider pair user %s, project %s', (user, project, provider, source, issues, board) => {
    expect(resolveSettings({ user: prov(user), project: prov(project) })).toEqual({ ...ANSWERS(provider, source), issues, board, mirrored: false });
  });

  it('reads a closer provider as both keys', () => {
    expect(resolveSettings({ user: tr({ issues: true }), project: prov('agentask') })).toMatchObject({ issues: false, board: true, mirrored: false });
    expect(resolveSettings({ user: tr({ integration: 'agentistics' }), project: prov('github') })).toMatchObject({ issues: true, board: false, mirrored: false });
  });

  it('refuses issues false over a file that says nothing, naming the file that set it', () => {
    const error = failure({ user: {}, project: tr({ issues: false }) });
    expect(error.code).toBe(2);
    expect(error.message).toContain(JSN);
    expect(error.message).toContain('integration: agentistics');
  });

  it('never turns mirroring on with the flag', () => {
    expect(resolveSettings({ flag: 'agentask' })).toMatchObject({ source: 'flag', board: true, issues: false, mirrored: false });
    const both = tr({ integration: 'agentistics' });
    expect(resolveSettings({ user: both, flag: 'agentask' })).toMatchObject({ board: true, issues: true, mirrored: true });
    expect(resolveSettings({ user: both, flag: 'github' })).toMatchObject({ provider: 'github', board: false, issues: true, mirrored: false });
  });

  it('refuses a config that asks for neither even when the flag decides', () => {
    expect(failure({ user: tr({ issues: false }), flag: 'github' }).code).toBe(2);
  });
});

const YML = '~/.loopwright/config.yml';
const JSN = '.loopwright/config.json';
const INVALID = [
  ['gate in the user file', { user: { gate: 1 } }, [YML, '"gate"']],
  ['verdict under tracker', { user: { tracker: { verdict: 'x' } } }, [YML, '"tracker.verdict"']],
  ['limits in the user file', { user: { limits: { params: { block: 9 } } } }, [YML, 'unknown key "limits"']],
  ['gate under tracker in the project', { project: { tracker: { gate: 1 } } }, [JSN, '"tracker.gate"']],
  ['url in the project file', { project: { tracker: { agentask: { url: 'http://a' } } } }, [JSN, '"tracker.agentask"', YML, 'tracker.agentask.url']],
  ['plain url in the project file', { project: { tracker: { url: 'http://a' } } }, [JSN, '"tracker.url"', YML]],
  ['unknown provider, user', { user: prov('jira') }, [YML, '"tracker.provider"', 'jira']],
  ['unknown provider, project', { project: prov('jira') }, [JSN, '"tracker.provider"', 'jira']],
  ['unknown provider, flag', { flag: 'jira' }, ['--tracker', 'jira', 'github']],
  ['url that is not http', { user: { tracker: { agentask: { url: 'ftp://x' } } } }, [YML, '"tracker.agentask.url"']],
  ['url that is not a url', { user: { tracker: { agentask: { url: 'nope' } } } }, [YML, '"tracker.agentask.url"']],
  ['tracker is not a mapping', { user: { tracker: 'github' } }, [YML, '"tracker"', 'mapping']],
  ['agentask is not a mapping', { user: { tracker: { agentask: 5 } } }, [YML, '"tracker.agentask"', 'mapping']],
  ['project tracker is a list', { project: { tracker: [] } }, [JSN, '"tracker"', 'mapping']],
  ['user file is a list', { user: ['a'] }, [YML, 'mapping']],
  ['project file is a list', { project: ['a'] }, [JSN, 'mapping']],
  ['dotted key in the user file', { user: { 'tracker.provider': 'agentask' } }, [YML, '"tracker.provider"', 'tracker: { provider: ... }']],
  ['dotted key under tracker', { user: { tracker: { 'agentask.url': 'http://a' } } }, [YML, '"tracker.agentask.url"', 'tracker: { agentask: { url: ... } }']],
  ['dotted key in the project file', { project: { 'tracker.provider': 'agentask' } }, [JSN, '"tracker.provider"', 'tracker: { provider: ... }']],
  ['dotted key under project tracker', { project: { tracker: { 'agentask.url': 'http://a' } } }, [JSN, '"tracker.agentask.url"']],
  ['a name every object has', { user: { tracker: { toString: 'x' } } }, [YML, 'unknown key "tracker.toString"']],
  ['unknown key holding an empty mapping', { user: { gate: {} } }, [YML, 'unknown key "gate"']],
  ['unknown empty mapping under tracker', { user: { tracker: { foo: {} } } }, [YML, 'unknown key "tracker.foo"']],
  ['unknown empty mapping under agentask', { user: { tracker: { agentask: { foo: {} } } } }, [YML, 'unknown key "tracker.agentask.foo"']],
  ['unknown empty mapping in the project', { project: { tracker: { foo: {} } } }, [JSN, 'unknown key "tracker.foo"']],
  ['an unknown key lists the whole user file, with full names', { user: { tracker: { agentask: { foo: 1 } } } }, ['accepted: tracker.provider, tracker.integration, tracker.issues, tracker.agentask.url, workers.provider)']],
  ['an unknown key in the project lists its full names', { project: { tracker: { foo: 1 } } }, ['accepted: tracker.provider, tracker.integration, tracker.issues)']],
  ['url in a list', { user: { tracker: { agentask: { url: ['http://a'] } } } }, [YML, '"tracker.agentask.url"']],
  ['unknown integration, user', { user: { tracker: { integration: 'jira' } } }, [YML, '"tracker.integration"', 'jira', 'agentistics or none']],
  ['unknown integration, project', { project: { tracker: { integration: 'jira' } } }, [JSN, '"tracker.integration"', 'jira', 'agentistics or none']],
  ['issues that is not a boolean', { project: { tracker: { issues: 'yes' } } }, [JSN, '"tracker.issues"', 'true or false']],
  ['provider next to integration, user', { user: { tracker: { provider: 'agentask', integration: 'none' } } }, [YML, '"tracker.provider"', '"tracker.integration"', 'integration: agentistics', 'issues: false']],
  ['provider next to integration, project', { project: { tracker: { provider: 'github', integration: 'none' } } }, [JSN, '"tracker.provider"', '"tracker.integration"', 'integration: agentistics', 'issues: false']],
  ['provider next to issues, user', { user: { tracker: { provider: 'agentask', issues: true } } }, [YML, '"tracker.provider"', '"tracker.issues"', 'integration: agentistics', 'issues: false']],
  ['provider next to issues, project', { project: { tracker: { provider: 'github', issues: false } } }, [JSN, '"tracker.provider"', '"tracker.issues"', 'integration: agentistics', 'issues: false']],
  ['integration none with issues false, user', { user: { tracker: { integration: 'none', issues: false } } }, [YML, 'integration: agentistics']],
  ['integration none with issues false, project', { project: { tracker: { integration: 'none', issues: false } } }, [JSN, 'integration: agentistics']],
];

describe('resolveSettings validation', () => {
  it.each(INVALID)('%s: exit 2 naming the file and the key', (_name, args, parts) => {
    const error = failure(args);
    expect(error).toBeInstanceOf(TrackerError);
    expect(error.code).toBe(2);
    parts.forEach((part) => expect(error.message).toContain(part));
  });

  it.each([[{ tracker: {} }], [{ tracker: { agentask: {} } }]])('accepts %j as nothing set', (user) => {
    expect(resolveSettings({ user })).toMatchObject({ provider: 'github', source: 'default' });
  });

  it('does not refuse provider in one file and integration in the other', () => {
    expect(() => resolveSettings({ user: prov('agentask'), project: { tracker: { integration: 'agentistics' } } })).not.toThrow();
  });

  it('reports every problem at once, and checks both files even when the flag decides', () => {
    const error = failure({ user: { gate: 1, tracker: { x: 1 } }, project: prov('jira'), flag: 'github' });
    ['"gate"', '"tracker.x"', '"tracker.provider"'].forEach((part) => expect(error.message).toContain(part));
  });
});

describe('readSettings', () => {
  afterEach(cleanup);
  it('reads both files, and nothing for a missing or empty one', () => {
    const ctx = makeCtx({ user: 'tracker:\n  provider: agentask\n', project: { tracker: { provider: 'github' } } });
    expect(readSettings(ctx)).toEqual({ user: { tracker: { provider: 'agentask' } }, project: { tracker: { provider: 'github' } } });
    expect(readSettings(makeCtx({ user: '' }))).toEqual({ user: null, project: undefined });
  });

  it('refuses a file it cannot read, naming it', () => {
    const ctx = makeCtx();
    mkdirSync(join(ctx.home, '.loopwright', 'config.yml'), { recursive: true });
    const error = failureOf(() => readSettings(ctx));
    expect(error).toBeInstanceOf(TrackerError);
    expect(error.code).toBe(2);
    expect(error.message).toContain('~/.loopwright/config.yml');
  });

  it('refuses a file that does not parse, naming it', () => {
    expect(() => readSettings(makeCtx({ user: 'tracker: [unclosed' }))).toThrow(/~\/\.loopwright\/config\.yml/);
    expect(() => readSettings(makeCtx({ project: '{nope' }))).toThrow(/\.loopwright\/config\.json/);
  });
});
