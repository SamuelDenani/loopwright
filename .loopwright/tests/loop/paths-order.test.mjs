import { describe, it, expect } from 'vitest';
import { force, out, paths, planned, shop, taskOf, tasksEvent } from './next-support.mjs';

const mk = (id, extra) => taskOf(id, { title: `Task ${id}`, paths: [`src/t${id}/**`], ...extra });
const MEET = ['src/shared/**'];
const ledgers = (own, other) => ({ 12: [tasksEvent([mk(61), mk(62)]), ...own], ...(other ? { 7: [tasksEvent([mk(40)]), ...other] } : {}) });

describe('two tasks whose plans grew into each other', () => {
  const both = ledgers([...planned(61, 'd1', MEET, 2), ...planned(62, 'd2', MEET, 4)]);

  it('let the one that went first go on, and say which task waits for it', async () => {
    const { code, out: text } = await paths(shop(both), '--task', '61');
    expect(code).toBe(0);
    expect(text.split('\n').slice(-2)).toEqual(['Goes on: #62 waits for #61: its src/shared/** meets src/shared/** of #61', 'Nothing else collides with what runs.']);
  });

  it('make the other one wait for it', async () => {
    const { code, out: text } = await paths(shop(both), '--task', '62');
    expect(code).toBe(1);
    expect(text).toContain('REFUSED paths: #62 waits for #61, which runs: its src/shared/** meets src/shared/** of #61');
  });

  it('say it as data with --json', async () => {
    const json = JSON.parse((await paths(shop(both), '--task', '61', '--json')).out);
    expect(json).toMatchObject({ ok: true, clashes: [], goes: [{ with: { rfc: 12, id: 62 } }] });
  });
});

describe('a task with a coder goes before one with only a plan', () => {
  it('whatever the time of the plan, and by the time of the first coder between two coders', async () => {
    const events = [...planned(61, 'd1', MEET, 2), ...planned(62, 'd2', MEET, 3), out(62, 'd3', 5)];
    expect((await paths(shop(ledgers(events)), '--task', '62')).code).toBe(0);
    expect((await paths(shop(ledgers(events)), '--task', '61')).code).toBe(1);
    const coders = [...planned(61, 'd1', MEET, 2), out(61, 'd3', 6), ...planned(62, 'd2', MEET, 3), out(62, 'd4', 5)];
    expect((await paths(shop(ledgers(coders)), '--task', '62')).code).toBe(0);
    expect((await paths(shop(ledgers(coders)), '--task', '61')).code).toBe(1);
  });

  it('is the first coder that counts, not a later one', async () => {
    const events = [out(61, 'd1', 2), ...planned(62, 'd2', MEET, 3), out(62, 'd3', 4), ...planned(61, 'd4', MEET, 8)];
    expect((await paths(shop(ledgers(events)), '--task', '61')).code).toBe(0);
  });
});

describe('a force that another RFC recorded', () => {
  const MINE = planned(61, 'd1', MEET, 1);
  const THEIRS = planned(40, 'd1', MEET, 3);

  it('is seen from the side that would have gone on: nothing waits for it, and it is said as data too', async () => {
    const forced = ledgers(MINE, [...THEIRS, force(40, 61, 'Both go on, I merge by hand.', 5)]);
    const { code, out: text } = await paths(shop(forced), '--task', '61');
    expect(code).toBe(0);
    expect(text).not.toContain('Goes on');
    expect(text.split('\n').at(-1)).toBe('Nothing collides with what runs.');
    expect(JSON.parse((await paths(shop(forced), '--task', '61', '--json')).out)).toMatchObject({ ok: true, goes: [] });
  });

  it('is for that pair alone, and with words: a force over another task, or an empty one, changes nothing', async () => {
    for (const events of [[force(40, 99, 'Go on.', 5)], [force(40, 61, ' ', 5)], [force(41, 61, 'Go on.', 5)]]) {
      expect((await paths(shop(ledgers(MINE, [...THEIRS, ...events])), '--task', '61')).out).toContain('Goes on: RFC 7 #40 waits for #61');
    }
  });
});

describe('two tasks with the same first dispatch time', () => {
  it('go by the number of the RFC, then of the task: the lower one goes on', async () => {
    const same = ledgers([...planned(61, 'd1', MEET, 2), ...planned(62, 'd2', MEET, 2)]);
    expect((await paths(shop(same), '--task', '61')).code).toBe(0);
    expect((await paths(shop(same), '--task', '62')).code).toBe(1);
    const rfcs = ledgers(planned(61, 'd1', MEET, 2), planned(40, 'd1', MEET, 2));
    expect((await paths(shop(rfcs), '--task', '61')).code).toBe(1);
  });
});

describe('a plan with more than one path', () => {
  it('lists as added only those that the registered paths do not cover, and meets a task by any of its paths', async () => {
    const root = shop(ledgers([...planned(61, 'd1', ['src/t61/**', 'src/more/**', 'src/extra/**'], 2)], [...planned(40, 'd1', ['src/other/**', 'src/extra/**'], 1)]));
    const { code, out: text } = await paths(root, '--task', '61');
    expect(code).toBe(1);
    expect(text).toContain('The plan added: src/more/**, src/extra/**');
    expect(text).toContain('REFUSED paths: #61 waits for RFC 7 #40, which runs: its src/extra/** meets src/extra/** of RFC 7 #40');
  });
});

describe('two tasks of different RFCs', () => {
  it('are ordered by the time of their events', async () => {
    const early = ledgers(planned(61, 'd1', MEET, 3), planned(40, 'd1', MEET, 1));
    expect((await paths(shop(early), '--task', '61')).code).toBe(1);
    const late = ledgers(planned(61, 'd1', MEET, 1), planned(40, 'd1', MEET, 3));
    const { code, out: text } = await paths(shop(late), '--task', '61');
    expect(code).toBe(0);
    expect(text).toContain('Goes on: RFC 7 #40 waits for #61');
  });
});
