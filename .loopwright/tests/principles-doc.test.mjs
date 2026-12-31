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
    const flat = (id) => opinions.get(id).body.replace(/\s+/g, ' ');
    expect(flat('P13')).toContain('What may run together, what is finished and what may be reopened are computed from recorded facts, never recalled by the agent that directs the work.');
    expect(flat('P14')).toContain('What the loop ships is method. What is true of a host is written in the host, by its onboarding, and approved there. No agent touches code without it.');
  });
});

describe('the territories', () => {
  const rows = [...text.matchAll(/^\| (T\d+) \| (.*?) \| (.*?) \| (.*?) \|$/gm)].map(([, id, name, seam, standard]) => ({ id, name, seam, standard }));

  it('keep T1 to T8 in place and add T9, the persona', () => {
    expect(rows.map(({ id }) => id)).toEqual(['T1', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'T8', 'T9']);
    expect(rows[8]).toMatchObject({ seam: '`persona`', name: 'How a repo is divided and described' });
    expect(rows[8].standard).toMatch(/`map\.yml`.*builder.*reviewer.*`\/onboard`/);
  });
});

describe('the amendments', () => {
  const amendments = text.slice(text.indexOf('## Amendments'));

  it('start with a dated entry that names RFC #33, and no longer say that there are none', () => {
    expect(amendments).not.toContain('There are no amendments yet');
    expect(amendments).toMatch(/^- \d{4}-\d{2}-\d{2}, RFC #33: [\s\S]*P13[\s\S]*P14[\s\S]*T9/m);
  });
});
