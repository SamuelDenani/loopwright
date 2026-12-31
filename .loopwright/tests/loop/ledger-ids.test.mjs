import { describe, it, expect } from 'vitest';
import { isTask, readRfc, readTask, shown, sortIds } from '../../loop/lib/ledger/ids.mjs';

describe('the ids of the ledger', () => {
  it('read a whole number, in a number or in text, as the number: so that a ledger that exists reads as before', () => {
    expect([readRfc(61), readRfc('61'), readTask(61), readTask('61')]).toEqual([61, 61, 61, 61]);
  });

  it('read a card as t- and a piece as s-, with hex digits, and nothing across', () => {
    expect([readRfc('t-3750c3f14f'), readTask('s-3750c3f14f')]).toEqual(['t-3750c3f14f', 's-3750c3f14f']);
    expect([readRfc('s-3750c3f14f'), readTask('t-3750c3f14f')]).toEqual([undefined, undefined]);
  });

  it.each([undefined, null, 0, -4, 1.5, '0', '007', '#61', ' 61', 't-', 's-xyz', 't-ABC', '../x', [61]])('read %j as nothing', (value) => {
    expect([readRfc(value), readTask(value)]).toEqual([undefined, undefined]);
  });

  it('say a number as #61 and a piece as it is', () => {
    expect([shown(61), shown('s-3750c3f14f')]).toEqual(['#61', 's-3750c3f14f']);
  });

  it('take as a task in an event a whole number or an s- id, and never the text of a number', () => {
    expect([isTask(61), isTask('s-ab12'), isTask('61'), isTask('t-ab12'), isTask(null)]).toEqual([true, true, false, false, false]);
  });

  it('sort the numbers first, in order, then the others', () => {
    expect(sortIds(['t-b', 10, 't-a', 9])).toEqual([9, 10, 't-a', 't-b']);
  });
});
