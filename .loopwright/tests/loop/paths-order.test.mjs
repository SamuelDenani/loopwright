import { describe, it, expect } from 'vitest';
import { out, paths, planned, shop, taskOf, tasksEvent } from './next-support.mjs';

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
