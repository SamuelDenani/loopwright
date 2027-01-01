/**
 * docs/loopwright/workers.md is one page that a person follows. These tests hold it to the code: each `loop`
 * command it names exists, its table of states is the one of the code, and its setting and range are accepted.
 */
import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { parse } from 'yaml';
import { RANGE } from '../tracker/lib/agentistics-version.mjs';
import { resolveWorkers } from '../tracker/lib/settings.mjs';
import { callsIn } from './skills-support.mjs';
import { problemsOfCall, statesOf, usageOf } from './workers-support.mjs';

const ROOT = resolve(import.meta.dirname, '../..');
const PAGE = join(ROOT, 'docs/loopwright/workers.md');
const page = readFileSync(PAGE, 'utf8');
const doc = (name) => readFileSync(join(ROOT, name), 'utf8');
const calls = callsIn(page).filter(({ command }) => command === 'worker').map(({ words }) => words.slice(1));
const tableStates = [...page.matchAll(/^\| `([a-z-]+)` \|/gm)].map(([, state]) => state).sort();

describe('the commands of workers.md', () => {
  it('are calls of `worker`, each a subcommand that exists, with the positionals and flags of its usage line', async () => {
    const usage = await usageOf();
    expect(calls.length).toBeGreaterThan(1);
    expect(calls.flatMap((words) => problemsOfCall(words, usage).map((problem) => `worker ${words.join(' ')}: ${problem}`))).toEqual([]);
  });

  it('name every subcommand that `loop worker` lists', async () => {
    const names = Object.keys(await usageOf());
    expect(names.length).toBeGreaterThan(1);
    expect(names.filter((name) => !new RegExp(`\`(loop )?worker ${name}\\b|\`${name}\``).test(page))).toEqual([]);
  });

  it('name no `loop worker` that does not exist', async () => {
    const usage = await usageOf();
    const named = [...page.matchAll(/`(?:loop )?worker (\w+)/g)].map(([, name]) => name);
    expect(named.filter((name) => !(name in usage))).toEqual([]);
  });
});

describe('the table of states of workers.md', () => {
  it('is the table of the code: the same states, each with a step for the leader', async () => {
    const states = await statesOf();
    expect(tableStates).toEqual(states);
    const { nextStep } = await import('../loop/lib/worker/state.mjs');
    expect(states.filter((state) => !nextStep(state, { dispatch: 'd1', rfc: '1', session: 's' }))).toEqual([]);
  });

  it('says what the code waits for: a minute for a session that was just opened, and a list that cannot be read is never dead', () => {
    expect(page).toMatch(/Listed and active, or just opened/);
    expect(page).toMatch(/`unknown` \| The list could not be read \| Waits\. It is never counted as dead/);
  });
});

describe('the settings of workers.md', () => {
  it('are accepted: the yaml block as the user file, and the flag, and the range of versions as the code states it', () => {
    const [user] = [...page.matchAll(/^```yaml\n([\s\S]*?)^```/gm)].map(([, body]) => parse(body));
    expect(resolveWorkers({ user })).toMatchObject({ provider: 'subagent', source: 'user' });
    expect(resolveWorkers({ user, managed: 'x' }).provider).toBe('subagent');
    expect(resolveWorkers({ user: { workers: { provider: 'agentistics' } }, flag: 'subagent' }).provider).toBe('subagent');
    expect(page).toContain(RANGE);
    expect(page).toContain('`~/.loopwright/config.yml`');
  });

  it('say that a project file may not set it', () => {
    expect(page).toMatch(/A project file may not set it/);
    expect(() => resolveWorkers({ project: { workers: { provider: 'agentistics' } } })).toThrow(/workers/);
  });
});

describe('the page', () => {
  it('is one page of fewer than 120 lines, with no em dash', () => {
    expect(page.split('\n').length).toBeLessThan(120);
    expect(page).not.toContain('\u2014');
  });

  it('links only to pages that exist', () => {
    const links = [...page.matchAll(/\]\(([^)#]+)(?:#[^)]*)?\)/g)].map(([, target]) => target).filter((target) => !/^https?:/.test(target));
    expect(links.length).toBeGreaterThan(0);
    expect(links.filter((target) => !existsSync(join(dirname(PAGE), target)))).toEqual([]);
  });

  it('says that it is experimental and Claude Code only, is not off by default, and was not yet run on a real machine, nor announced', () => {
    expect(page).toMatch(/experimental and Claude Code only/);
    expect(page).not.toMatch(/It is off/);
    expect(page).not.toMatch(/Turn it on/);
    expect(page).toMatch(/not yet (been )?(run|tried|proven)[^.]*real/i);
    expect(page).toMatch(/the mode is not announced/);
  });

  it('says the order in one sentence, as the code has it, the standing yes, and how to turn it off', () => {
    expect(page).toContain('The flag wins, then the user file, then a session that Agentistics opened, then subagent.');
    expect(resolveWorkers({ managed: 'x' })).toEqual({ provider: 'agentistics', source: 'session' });
    expect(page).toContain('Opening the session from Agentistics is your standing yes to open workers for tasks you approved');
    expect(page).toContain('`workers.provider: subagent`');
    expect(page).toContain('`--workers subagent`');
  });

  it('no longer tells to set or unset the user file in the real install steps, and keeps the hand of what was never seen', () => {
    const steps = page.slice(page.indexOf('## Try it on a real install'), page.indexOf('## What was never run'));
    expect(steps).not.toMatch(/Set the user file|taking `workers` out/);
    expect(page).toMatch(/`AGENTOP_MANAGED_ID` in a real session, was not seen/);
  });

  it('is said in README.md and loop-harness.md as on for a session that Agentistics opened, not as off', () => {
    for (const file of ['README.md', 'docs/loopwright/loop-harness.md']) {
      expect(doc(file).replace(/\s+/g, ' ')).not.toMatch(/experimental and off|if you turn it on/);
    }
  });

  it('says what the guard refuses as the code has it: `heavy` beside `run`, and the writing commands of gh', () => {
    expect(page).toMatch(/other than `session list`, `run` and `heavy`, the writing commands of `gh issue` and `gh pr`/);
  });

  it('keeps the honouring of local settings in what only a real run settles, and says what a plain session showed', () => {
    expect(page).toMatch(/- That a session that Agentistics opened honours the specialist in its local settings\. A plain Claude Code session did.*One that Agentistics opened was not seen/);
  });

  it('says what a real session showed of the guard, as the PR of #67 states it, and no more', () => {
    expect(page).toMatch(/of 13 calls the 8 that it should refuse were refused.*the 5 that it should allow passed/);
    expect(page).toMatch(/With a guard that cannot start, all 13 were blocked/);
  });
});

describe('where the page is linked from', () => {
  it.each(['README.md', 'docs/loopwright/loop-harness.md', 'docs/loopwright/tracker.md', 'docs/loopwright/principles.md'])('%s', (file) => {
    expect(doc(file)).toMatch(/workers\.md/);
  });

  it('onboarding.md names it, and tracker.md, in the list of what an upgrade adds', () => {
    const upgrade = doc('docs/loopwright/onboarding.md').split('## Upgrading from v0.4.0')[1];
    expect(upgrade).toMatch(/`tracker\.md` and `workers\.md`/);
  });

  it('the `loop worker` section of onboarding.md links the page', () => {
    const section = doc('docs/loopwright/onboarding.md').split('### `loop worker`')[1].split('\n## ')[0];
    expect(section).toContain('[workers.md](workers.md)');
  });

  it('onboarding.md says that the ledger is of an RFC, not of an issue with the design', () => {
    expect(doc('docs/loopwright/onboarding.md')).toContain('What the loop dispatched and decided for an RFC |');
    expect(doc('docs/loopwright/onboarding.md')).not.toContain('the issue with the design');
  });

  it('tracker.md lists workers.provider among the keys of the user file, and the page that explains it', () => {
    expect(doc('docs/loopwright/tracker.md')).toMatch(/user file takes `tracker\.provider`, `tracker\.agentask\.url` and `workers\.provider`/);
    expect(doc('docs/loopwright/tracker.md')).toContain('[workers.md](workers.md)');
  });
});
