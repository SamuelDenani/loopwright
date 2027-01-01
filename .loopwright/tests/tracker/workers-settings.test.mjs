import { describe, it, expect } from 'vitest';
import { resolveSettings, resolveWorkers, sourceLabel } from '../../tracker/lib/settings.mjs';
import { TrackerError } from '../../tracker/lib/errors.mjs';

const workers = (provider) => ({ workers: { provider } });
const failure = (fn) => {
  try {
    fn();
  } catch (error) {
    return error;
  }
  return null;
};
const YML = '~/.loopwright/config.yml';
const JSN = '.loopwright/config.json';

describe('resolveWorkers precedence', () => {
  it.each([
    ['nothing set', {}, 'subagent', 'default'],
    ['user only', { user: workers('agentistics') }, 'agentistics', 'user'],
    ['flag beats user', { user: workers('agentistics'), flag: 'subagent' }, 'subagent', 'flag'],
    ['flag alone', { flag: 'agentistics' }, 'agentistics', 'flag'],
    ['the board setting does not decide it', { user: { tracker: { provider: 'agentask' } } }, 'subagent', 'default'],
  ])('%s', (_name, args, provider, source) => {
    expect(resolveWorkers(args)).toEqual({ provider, source });
  });

  const FLAGS = [undefined, 'subagent', 'agentistics'];
  const grid = FLAGS.flatMap((flag) => FLAGS.flatMap((user) => [undefined, '', '  ', 'sess-1'].map((managed) => [flag, user, managed])));
  it.each(grid)('flag %s, user file %s, managed %j', (flag, user, managed) => {
    const opened = managed?.trim();
    const expected = flag ? { provider: flag, source: 'flag' } : user ? { provider: user, source: 'user' } : opened ? { provider: 'agentistics', source: 'session' } : { provider: 'subagent', source: 'default' };
    expect(resolveWorkers({ user: user ? workers(user) : undefined, flag, managed })).toEqual(expected);
  });

  it('still refuses workers in the project file when the session is managed', () => {
    const error = failure(() => resolveWorkers({ project: workers('agentistics'), managed: 'sess-1' }));
    expect(error).toBeInstanceOf(TrackerError);
    expect(error.code).toBe(2);
  });

  it('does not change what resolveSettings answers', () => {
    expect(resolveSettings({ user: workers('agentistics') })).toMatchObject({ provider: 'github', source: 'default' });
  });
});

describe('resolveWorkers validation', () => {
  it.each([
    ['workers in the project file', { project: workers('agentistics') }, [JSN, '"workers"', YML, 'workers.provider']],
    ['workers.provider, dotted, in the project file', { project: { 'workers.provider': 'agentistics' } }, [JSN, '"workers.provider"', YML]],
    ['an unknown key under workers in the project file', { project: { workers: { foo: 1 } } }, [JSN, '"workers"']],
    ['an unknown key under workers in the user file', { user: { workers: { foo: 1 } } }, [YML, 'unknown key "workers.foo"']],
    ['an unknown opener in the user file', { user: workers('docker') }, [YML, '"workers.provider"', 'docker', 'subagent or agentistics']],
    ['workers that is not a mapping', { user: { workers: 'agentistics' } }, [YML, '"workers"', 'mapping']],
    ['an unknown opener in the flag', { flag: 'docker' }, ['--workers', 'docker', 'subagent or agentistics']],
    ['a wrong key, whichever file the flag overrides', { user: { gate: 1 }, flag: 'subagent' }, [YML, '"gate"']],
  ])('%s: a config error naming the file and the key', (_name, args, parts) => {
    const error = failure(() => resolveWorkers(args));
    expect(error).toBeInstanceOf(TrackerError);
    expect(error.code).toBe(2);
    parts.forEach((part) => expect(error.message).toContain(part));
  });

  it('is checked whichever setting is asked, and says why a repo may not hold it', () => {
    const error = failure(() => resolveSettings({ project: workers('agentistics') }));
    expect(error.message).toContain('cloned repo');
    expect(failure(() => resolveSettings({ user: workers('docker') })).message).toContain('docker');
  });
});

describe('sourceLabel', () => {
  it('is one map for where a setting came from, with the name of the flag that decided', () => {
    expect(sourceLabel('flag', 'workers')).toBe('--workers flag');
    expect(sourceLabel('flag', 'tracker')).toBe('--tracker flag');
    expect(sourceLabel('session', 'workers')).toBe('this session was opened by Agentistics');
    expect(['project', 'user', 'default'].map((source) => sourceLabel(source, 'tracker'))).toEqual(['project setting', 'user setting', 'base default']);
  });
});
