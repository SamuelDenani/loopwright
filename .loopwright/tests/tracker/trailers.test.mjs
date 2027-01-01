import { describe, it, expect, afterEach } from 'vitest';
import { trailersOf, carriedBy } from '../../tracker/lib/trailers.mjs';
import { main } from '../../tracker/cli.mjs';
import { cleanup } from './ctx.mjs';
import { ghCtx, ok, issue } from './fake-gh.mjs';

afterEach(cleanup);

describe('the trailers of a PR body', () => {
  it.each([
    ['Closes #12', { agentask: [], github: ['12'] }],
    ['Part of #12', { agentask: [], github: ['12'] }],
    ['closes #12\r\nPART OF #13', { agentask: [], github: ['12', '13'] }],
    ['Loopwright-Task: agentask:s-0a1', { agentask: ['s-0a1'], github: [] }],
    ['loopwright-task: agentask:t-0a1  ', { agentask: ['t-0a1'], github: [] }],
    ['Why\n\nLoopwright-Task: agentask:s-1\nLoopwright-Task: agentask:s-2\nCloses #4', { agentask: ['s-1', 's-2'], github: ['4'] }],
  ])('reads %j', (body, found) => {
    expect(trailersOf(body)).toEqual(found);
  });

  it('counts a task once however many times its trailer is there', () => {
    expect(trailersOf('Closes #12\nCloses #12\nPart of #12')).toEqual({ agentask: [], github: ['12'] });
    expect(trailersOf('Loopwright-Task: agentask:s-1\nLoopwright-Task: agentask:s-1')).toEqual({ agentask: ['s-1'], github: [] });
  });

  it.each([
    'This closes #12 once it merges',
    '  Closes #12',
    '> Closes #12',
    '- Closes #12',
    'Closes owner/repo#12',
    'Closes #12abc',
    'Closes #',
    'Fixes #12',
    'see Loopwright-Task: agentask:s-1',
    'Loopwright-Task: github:12',
    'Loopwright-Task: agentask:s-1 and more',
    'Loopwright-Task: agentask:../etc',
    '',
    undefined,
  ])('does not count %j, which only mentions one', (body) => {
    expect(trailersOf(body)).toEqual({ agentask: [], github: [] });
  });
});

describe('trailers inside a fenced code block', () => {
  const none = { agentask: [], github: [] };
  it.each([
    ['```\nCloses #12\n```', none],
    ['~~~\nLoopwright-Task: agentask:s-1\n~~~', none],
    ['   ```md\nCloses #12\n```\nCloses #13', { agentask: [], github: ['13'] }],
    ['````\n```\nCloses #12\n```\nCloses #14\n````\nCloses #15', { agentask: [], github: ['15'] }],
    ['~~~\n```\nCloses #12\n```\nCloses #16\n~~~\nCloses #17', { agentask: [], github: ['17'] }],
    ['Why\n```\nCloses #12\nnever closed', none],
    ['    ```\nCloses #12', { agentask: [], github: ['12'] }],
    ['```js inline ```\nCloses #12', { agentask: [], github: ['12'] }],
    ['~~~js `inline` ~~~\nCloses #12\n~~~\nCloses #18', { agentask: [], github: ['18'] }],
    ['```js\nCloses #12\n```\nCloses #19', { agentask: [], github: ['19'] }],
  ])('reads %j', (body, found) => {
    expect(trailersOf(body)).toEqual(found);
  });
});

describe('carriedBy', () => {
  const find = (n) => ({ 2: 's-a', 3: 's-b' })[n];
  it.each([
    ['Closes #3\nLoopwright-Task: agentask:s-a', ['s-a']],
    ['Part of #3', ['s-b']],
    ['Closes #2\nPart of #3', ['s-a', 's-b']],
    ['Closes #99', []],
    ['Closes #3\nCloses #3', ['s-b']],
    ['```\nLoopwright-Task: agentask:s-z\nCloses #3\n```', []],
    [undefined, []],
  ])('reads %j', (body, tasks) => {
    expect(carriedBy(body, find)).toEqual(tasks);
  });
});

describe('what the tracker writes is what it reads', () => {
  const trailer = async (ref, base, gh) => {
    const { ctx } = ghCtx({ 'GET issues/12': ok(issue(12)), 'GET repo': ok({ default_branch: 'main' }), ...gh });
    return (await main(['trailer', ref, '--base', base], ctx)).out;
  };

  it.each([['main', 'Closes'], ['feat/x', 'Part of']])('on GitHub, for a PR into %s', async (base) => {
    expect(trailersOf(await trailer('12', base))).toEqual({ agentask: [], github: ['12'] });
  });

  it('on the board', async () => {
    expect(trailersOf(await trailer('s-00ab1', 'main'))).toEqual({ agentask: ['s-00ab1'], github: [] });
    expect(trailersOf(await trailer('t-00ab1', 'main'))).toEqual({ agentask: ['t-00ab1'], github: [] });
  });
});
