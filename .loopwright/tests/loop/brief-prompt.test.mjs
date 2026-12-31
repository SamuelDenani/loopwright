import { describe, it, expect } from 'vitest';
import { ROLES } from '../../loop/lib/brief.mjs';
import { MAP, outOfOrder, promptFor } from './brief-support.mjs';

const ROLE_LINE = {
  coder: 'You are the coder of this task.',
  reviewer: 'You are the reviewer of this task.',
  planner: 'You are the planner of this task. You change no code.',
  investigator: 'You are the investigator of this task. You change no code.',
};
const PATHS = {
  coder: 'Paths: change nothing outside them.',
  reviewer: 'Paths: what is under review.',
  planner: 'Paths: what the plan covers.',
  investigator: 'Paths: where to start looking.',
};
const OWN = {
  coder: ['Step 2 of 3:', '> Take the card off the total.', 'Commit as Vera: git -c author.name="loopwright/Vera" commit.'],
  reviewer: ['Reviews:', '- coder, step 2 of #61', 'Scope: step', 'The diff:', '> git diff main...task/61'],
  planner: [],
  investigator: ['Symptom:', '> A cart of 1000 cents is charged 1000 with a card of 400.'],
};
const OTHER_AREA = [
  '## What is true of the other areas this work touches', '### catalog', 'Lists what the shop sells.',
  '- Rule: A price is never negative. (src/catalog/price.ts:1)',
  '- catalog published-by checkout: Orders are listed by it. (src/catalog/list.ts:1)',
  '- checkout consumes catalog: Prices come from it. (src/checkout/totals.ts:1)',
];
const REPO = [
  '## This repo', 'A paid order is never charged twice.', 'Off limits, whatever the brief says: nothing there is written, and reading it is fine.',
  '- src/generated/**: generated from the API schema', '### Commands', 'COMMANDS', '### Shortcuts', 'SHORTCUTS',
];
const criteria = ['Criteria:', '- A1', '  Action: Pay with a gift card', '  Effect: The total drops by its value', '  Check: A test pays with one'];
const BRIEF = (role) => [
  '## Your brief', ROLE_LINE[role], 'Task #61: Accept a gift card as payment', ...OWN[role],
  PATHS[role], '- src/checkout/place.ts', '- src/checkout/totals.ts', '- src/catalog/list.ts', 'Read first:', '- README.md',
  ...criteria, 'Outside your scope:', '- Issuing cards.', 'Done when: A1 proven, one commit.',
];
const ANSWER = ['## How to answer', 'End with one block fenced as ```json', '- done, when', '- needs-clarification', '- outside-scope', '- blocked', 'evidence is each command you ran'];

describe('the prompt of each role', () => {
  it.each(ROLES)('holds, in this order, every part of the persona, the facts, the brief and the shape of a %s', (role) => {
    expect(outOfOrder(promptFor(role), ['You are Vera, the builder of checkout.', ...OTHER_AREA, ...REPO, ...BRIEF(role), ...ANSWER])).toEqual([]);
  });

  it.each(ROLES)('names the role of a %s in one line, and a commit line only for a coder', (role) => {
    const text = promptFor(role);
    expect(text.split('\n').filter((line) => line.startsWith('You are the '))).toEqual([ROLE_LINE[role]]);
    expect(text.includes('author.name')).toBe(role === 'coder');
    expect(text.includes('You change no code')).toBe(role === 'planner' || role === 'investigator');
  });

  it('has the fix of a coder in place of a step, and the branch scope of a reviewer', () => {
    const fix = promptFor('coder', { step: undefined, fix: 'The gate is red in src/checkout/place.ts.', finding: 'The gate is red' });
    expect(outOfOrder(fix, ['Task #61', 'Fix:', '> The gate is red in src/checkout/place.ts.', 'Paths:'])).toEqual([]);
    expect(fix).not.toContain('Step 2 of 3');
    expect(promptFor('reviewer', { scope: 'branch' })).toContain('\nScope: branch, the whole branch against every criterion.\n');
    expect(promptFor('reviewer', { scope: 'step' })).toContain('\nScope: step, the work named above and nothing else.\n');
  });

  it('says that nothing is named, when nothing is outside, and leaves out what is not given', () => {
    const text = promptFor('coder', { outside: [], readFirst: [] });
    expect(text).toContain('- Nothing is named. Anything the paths do not cover is not yours.');
    expect(text).not.toContain('Read first:');
    expect(promptFor('coder', {}, { map: { areas: MAP.areas } })).not.toContain('never to happen');
  });
});
