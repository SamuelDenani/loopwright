import { describe, it, expect } from 'vitest';
import { closed, force, merged, next, nextJson, shop, taskOf, tasksEvent } from './next-support.mjs';
import { callLoop } from './support.mjs';

const TASKS = [taskOf(61, { paths: ['src/a/**'] }), taskOf(62, { paths: ['src/b/**'], blockedBy: [61] })];
const waits = (json) => json.wait.find(({ id }) => id === 62)?.reasons;

describe('a blocker that was closed without a merge (4)', () => {
  it('does not free what waits for it, and says so in words', async () => {
    const root = shop({ 12: [tasksEvent(TASKS), closed(61, 3)] });
    expect(waits(await nextJson(root))).toEqual([{ kind: 'closed', by: [61] }]);
    expect((await next(root)).out.split('\n').slice(-3)).toEqual(['Waits:', '  #62 Task 62: src/b/**', '    #61 was closed without a merge']);
  });

  it('frees it when the person said so for that pair, with words, and not for another pair or empty words', async () => {
    const free = async (events) => (await nextJson(shop({ 12: [tasksEvent(TASKS), closed(61, 3), ...events] }))).start.map(({ id }) => id);
    expect(await free([force(62, 61, 'Go on without it.', 4)])).toEqual([62]);
    expect(await free([force(62, 99, 'Go on without it.', 4)])).toEqual([]);
    expect(await free([force(62, 61, '  ', 4)])).toEqual([]);
  });

  it('is freed only by a force that was recorded after the close, and not by one recorded for an overlap before it', async () => {
    const free = async (events) => (await nextJson(shop({ 12: [tasksEvent(TASKS), ...events] }))).start.map(({ id }) => id);
    expect(await free([force(62, 61, 'Overlap is fine.', 2), closed(61, 3)])).toEqual([]);
    expect(await free([force(62, 61, 'Overlap is fine.', 2), closed(61, 3), force(62, 61, 'Go on without it.', 4)])).toEqual([62]);
    // Events carry a time to the millisecond, and a force and a close can share one: the order of the lines is what counts.
    expect(await free([closed(61, 3), force(62, 61, 'Go on without it.', 3)])).toEqual([62]);
    expect(await free([force(62, 61, 'Overlap is fine.', 3), closed(61, 3)])).toEqual([]);
  });

  it('is freed by a merge, as before, and the other blocker still holds', async () => {
    const three = [...TASKS, taskOf(63, { paths: ['src/c/**'], blockedBy: [61, 64] }), taskOf(64, { paths: ['src/d/**'] })];
    const json = await nextJson(shop({ 12: [tasksEvent(three), merged(61, 3)] }));
    expect(json.start.map(({ id }) => id)).toEqual([62, 64]);
    expect(json.wait.find(({ id }) => id === 63).reasons).toEqual([{ kind: 'blocked', by: [64] }]);
  });

  it('is said by loop status for the task that waits', async () => {
    const root = shop({ 12: [tasksEvent(TASKS), closed(61, 3)] });
    expect((await callLoop(['status', '--rfc', '12'], { root, home: root })).out).toContain('#62 Task 62: waiting on #61 (closed, not merged)');
  });
});
