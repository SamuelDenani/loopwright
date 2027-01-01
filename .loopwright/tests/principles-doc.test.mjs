/**
 * principles.md names what each opinion rejects and which file enforces it.
 * A pointer to a file that is gone is a lie, and an id that moved breaks every
 * RFC that cites it.
 */
import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '../..');
const text = readFileSync(join(ROOT, 'docs/loopwright/principles.md'), 'utf8');

const OPINION = /^- \*\*(P\d+) — ([^.]+)\.\*\*(.*(?:\n(?! {0,2}- \*\*|\*\*|## ).*)*)/gm;
const opinions = new Map([...text.matchAll(OPINION)].map(([, id, name, body]) => [id, { name, body }]));
const pointersOf = ({ body }) => {
  const line = /^ {2}- `enforced by:`(.*(?:\n {4}.*)*)/m.exec(body);
  return line === null ? [] : [...line[1].matchAll(/`([^`]+)`/g)].map(([, path]) => path);
};

const FIRST_TWELVE = [
  'Flow', 'Done', 'Ratchet', 'Integrity', 'Failure blocks', 'Mediation',
  'Policy', 'Irreversibles', 'Test first', 'Fresh review', 'Vertical slices', 'Vocabulary',
];

const flat = (id) => opinions.get(id).body.replace(/\s+/g, ' ');

describe('the opinions', () => {
  it('keep the id and the name of the first twelve, and add P13 and P14 after them', () => {
    expect([...opinions].map(([id, { name }]) => `${id} ${name}`)).toEqual([
      ...FIRST_TWELVE.map((name, at) => `P${at + 1} ${name}`),
      'P13 Bookkeeping',
      'P14 Ground',
    ]);
  });

  it.each(['P13', 'P14'])('%s says what it rejects and names the files that enforce it', (id) => {
    expect(opinions.get(id).body).toMatch(/^ {2}- `rejects:` \S/m);
    expect(pointersOf(opinions.get(id)).length).toBeGreaterThan(0);
  });

  it('P13 names where "done without evidence" is refused', () => {
    expect(pointersOf(opinions.get('P13'))).toContain('.loopwright/loop/lib/outcome-done.mjs');
  });

  it('point at files that exist, wherever a pointer is given', () => {
    const missing = [...opinions].flatMap(([id, opinion]) => pointersOf(opinion).filter((path) => !existsSync(join(ROOT, path))).map((path) => `${id}: ${path}`));
    expect(missing).toEqual([]);
  });

  it('say P13 and P14 as RFC #33 worded them', () => {
    expect(flat('P13')).toContain('What may run together, what is finished and what may be reopened are computed from recorded facts, never recalled by the agent that directs the work.');
    expect(flat('P14')).toContain('What the loop ships is method. What is true of a host is written in the host, by its onboarding, and approved there. No agent touches code without it.');
  });
});

describe('the amendments of RFC #32', () => {
  it('P1 says RFC, task and PR, and that the approved text is readable where the PR is reviewed', () => {
    expect(flat('P1')).toContain('Work flows RFC, then tasks, then PRs. Where they are tracked is detail (T10), and their approved text is readable from where the PR is reviewed. State lives in artifacts, never in session memory. The trigger is detail; the flow is core.');
    expect(flat('P1')).toMatch(/`rejects:` a loop that keeps task state in session memory.*a tracker that holds the only copy of an approved text where the reviewer of the PR cannot read it/);
  });

  it('P1 names the files that write the approved text into the repo and read it back', () => {
    expect(pointersOf(opinions.get('P1'))).toEqual(expect.arrayContaining([
      '.claude/skills/execute-issue/SKILL.md',
      '.loopwright/tracker/lib/rfc-folder.mjs',
      '.loopwright/tracker/adapters/agentask-write.mjs',
    ]));
  });

  it('P7 names the settings loader as what refuses the keys of both files', () => {
    expect(flat('P7')).toMatch(/`\.loopwright\/tracker\/lib\/settings\.mjs`, which refuses any key of the user file that it does not list, and any tracker or workers key of the project file that it does not list/);
  });

  it('P7 says that the file of the user is not policy, takes a closed list of keys, and names the loader', () => {
    expect(flat('P7')).toContain('The file of the user (`~/.loopwright/config.yml`) is not policy. It takes a closed list of keys, none of which can change what the gate demands, and any other key is refused.');
    expect(pointersOf(opinions.get('P7'))).toEqual(expect.arrayContaining(['.loopwright/scripts/lib/paths.mjs', '.loopwright/tracker/lib/settings.mjs']));
  });

  it('keep the other ten opinions as they were', () => {
    expect(flat('P2')).toContain('"Done" is determined by configured checks');
    expect(flat('P8')).toContain('Irreversible actions require a human by default.');
  });

  it('an artifact before production is a tracked item and a PR, not an issue and a PR', () => {
    expect(text).toContain('A tracked item and a PR exist before');
    expect(text).not.toContain('An issue and a PR exist');
  });
});

describe('the territories', () => {
  const rows = [...text.matchAll(/^\| (T\d+) \| (.*?) \| (.*?) \| (.*?) \|$/gm)].map(([, id, name, seam, standard]) => ({ id, name, seam, standard }));

  it('keep T1 to T8 in place and add T9, the persona', () => {
    expect(rows.map(({ id }) => id).slice(0, 9)).toEqual(['T1', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'T8', 'T9']);
    expect(rows[8]).toMatchObject({ seam: '`persona`', name: 'How a repo is divided and described' });
    expect(rows[8].standard).toMatch(/`map\.yml`.*builder.*reviewer.*`\/onboard`/);
  });
});

describe('T10, where work is tracked', () => {
  const rows = [...text.matchAll(/^\| (T\d+) \| (.*?) \| (.*?) \| (.*?) \|$/gm)].map(([, id, name, seam, standard]) => ({ id, name, seam, standard }));

  it('is the last row, with the seam tracker and issues as the default, and says that T8 is how work enters', () => {
    expect(rows.map(({ id }) => id)).toEqual(['T1', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'T8', 'T9', 'T10']);
    expect(rows[9]).toMatchObject({ seam: '`tracker`', name: 'Where work is tracked' });
    expect(rows[9].standard).toMatch(/`github` \(issues\).*T8 is how work enters/);
  });

  it('says that issues are required when there is no integration, and that an integration can hold the work instead or together with mirroring issues', () => {
    expect(rows[9].standard).toMatch(/`github` \(issues\).*T8 is how work enters/);
    expect(rows[9].standard).toContain('required when there is no integration');
    expect(rows[9].standard).toContain('an integration can hold the work instead, or together with issues that mirror it');
  });

  it('keeps T3 in place, and its default names the opener: a local session with subagents, and workers.provider for visible sessions (A4)', () => {
    expect(rows[2]).toMatchObject({ name: 'Where and how agents execute', seam: '`runtime`' });
    expect(rows[2].standard).toBe('local session, each agent opened as a subagent; in a session that Agentistics opened, visible sessions (`workers.provider` decides otherwise): `docs/loopwright/workers.md`');
  });
});

describe('the amendments', () => {
  const amendments = text.slice(text.indexOf('## Amendments'));

  it('start with a dated entry that names RFC #33, and no longer say that there are none', () => {
    expect(amendments).not.toContain('There are no amendments yet');
    expect(amendments).toMatch(/^- \d{4}-\d{2}-\d{2}, RFC #33: [\s\S]*P13[\s\S]*P14[\s\S]*T9/m);
  });

  it('has one more, dated, that names RFC #32 and what it changed, after the one of RFC #33', () => {
    expect(amendments).toMatch(/^- \d{4}-\d{2}-\d{2}, RFC #32: [\s\S]*P1[\s\S]*P7[\s\S]*T10/m);
    expect(amendments).toMatch(/RFC #32: [\s\S]*Two sentences of the\s+Context/);
    expect(amendments.indexOf('RFC #33')).toBeLessThan(amendments.indexOf('RFC #32'));
  });

  it('says in the entry of RFC #32 that T3\'s default names the opener, and that no id or name changed (A4)', () => {
    const entry = amendments.slice(amendments.indexOf('RFC #32')).replace(/\s+/g, ' ');
    expect(entry).toMatch(/T3's default names the opener: a local session, with each agent opened as a subagent, and `workers\.provider` opens visible sessions instead\. No id or name changed\./);
  });

  it('has an entry of task #134, after the one of RFC #32, that says that T3\'s default depends on who opened the session', () => {
    expect(amendments).toMatch(/^- 2027-01-01, RFC #116, task #134: /m);
    expect(amendments.indexOf('RFC #32')).toBeLessThan(amendments.indexOf('task #134'));
    const entry = amendments.slice(amendments.indexOf('task #134')).replace(/\s+/g, ' ');
    expect(entry).toMatch(/T3's default now depends on who opened the session.*No id or name changed\./);
  });

  it('has an entry of task #123, after the one of task #134, that says that T10 changed and no id or name did', () => {
    expect(amendments).toMatch(/^- 2027-01-01, RFC #116, task #123: /m);
    expect(amendments.indexOf('task #134')).toBeLessThan(amendments.indexOf('task #123'));
    const entry = amendments.slice(amendments.indexOf('task #123')).replace(/\s+/g, ' ');
    expect(entry).toMatch(/T10/);
    expect(entry).toContain('No id or name changed.');
    expect(entry).not.toMatch(/P1|P7/);
  });
});
