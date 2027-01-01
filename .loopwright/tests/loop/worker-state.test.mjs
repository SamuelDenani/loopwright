import { describe, it, expect } from 'vitest';
import { nextStep, workerState } from '../../loop/lib/worker/state.mjs';

const OPENED = '2026-12-31T10:00:00.000Z';
const at = (seconds) => Date.parse(OPENED) + seconds * 1000;
const row = (status, activity) => ({ id: 'ses_1', status, activity });
// A worker that is listed, opened two minutes ago, never asked, with no answer: each case changes what it names.
const base = { answered: false, listRead: true, row: row('running', 'waiting'), openedAt: OPENED, askedAt: null, now: at(120) };
const stateOf = (change) => workerState({ ...base, ...change });

describe('the state of a worker', () => {
  it.each([
    ['a valid answer, whatever the session does', { answered: true, row: row('lost', null) }, 'answered'],
    ['a valid answer, whatever the list says', { answered: true, listRead: false, row: null }, 'answered'],
    ['a valid answer, with no row at all', { answered: true, row: null }, 'answered'],
    ['a list that could not be read, which is never ended', { listRead: false, row: null }, 'unknown'],
    ['a list that could not be read, with a row that is gone', { listRead: false, row: row('exited', 'exited') }, 'unknown'],
    ['a row that is unregistered', { row: row('unregistered', 'working') }, 'unknown'],
    ['a row that is external', { row: row('external', 'waiting') }, 'unknown'],
    ['a row that is unavailable', { row: row('unavailable', null) }, 'unknown'],
    ['an activity that is null', { row: row('running', null) }, 'unknown'],
    ['an activity that we do not know', { row: row('running', 'thinking') }, 'unknown'],
    ['a row with no status', { row: { id: 'ses_1', activity: 'working' } }, 'unknown'],
    ['a status that we do not know, with an activity that we do', { row: row('starting', 'working') }, 'unknown'],
    ['a status that we do not know, with an activity of exited', { row: row('gone-away', 'exited') }, 'unknown'],
    ['status exited', { row: row('exited', 'waiting') }, 'ended'],
    ['status closed', { row: row('closed', 'working') }, 'ended'],
    ['activity exited', { row: row('running', 'exited') }, 'ended'],
    ['no row, in a list that was read', { row: null }, 'ended'],
    ['status lost', { row: row('lost', 'working') }, 'lost'],
    ['waiting for the person to approve', { row: row('running', 'waiting-approval') }, 'needs-person'],
    ['working', { row: row('running', 'working') }, 'working'],
    ['working, long after it was opened', { row: row('running', 'working'), now: at(36_000) }, 'working'],
    ['waiting in the first minute after it was opened', { now: at(59) }, 'working'],
    ['waiting for exactly a minute', { now: at(60) }, 'silent'],
    ['waiting, long after it was opened', { now: at(600) }, 'silent'],
    ['waiting in the first minute after it was asked', { askedAt: at(300), now: at(330) }, 'working'],
    ['waiting a minute after it was asked', { askedAt: at(300), now: at(361) }, 'silent'],
    ['times given as numbers', { openedAt: at(0), askedAt: at(100), now: at(130) }, 'working'],
    ['an opening time that cannot be read', { openedAt: 'never', now: at(1) }, 'unknown'],
    ['an opening time that is missing', { openedAt: undefined }, 'unknown'],
    ['a time of asking that cannot be read', { askedAt: 'sometime' }, 'unknown'],
    ['a now that cannot be read', { now: 'later' }, 'unknown'],
    ['a now as an ISO string, in the first minute', { now: new Date(at(30)).toISOString() }, 'working'],
    ['a now as an ISO string, after it', { now: new Date(at(90)).toISOString() }, 'silent'],
    ['a now as a Date', { now: new Date(at(90)) }, 'silent'],
    ['an unreadable time of a worker that is working, which does not matter', { openedAt: 'never', row: row('running', 'working') }, 'working'],
  ])('is %s -> %s', (_, change, state) => {
    expect(stateOf(change)).toBe(state);
  });
});

describe('what the leader does next', () => {
  const dispatch = 'd14';
  const next = (state, extra) => nextStep(state, { dispatch, rfc: 32, session: 'ses_1', root: '/repo', cwd: '/repo-wt', ...extra });

  it.each([
    ['answered', /cd \/repo-wt && node \.loopwright\/loop\/cli\.mjs ledger return --dispatch d14 --input \/repo-wt\/\.loopwright\/run\/d14\/answer\.md --rfc 32$/],
    ['working', /cd \/repo && node \.loopwright\/loop\/cli\.mjs worker wait --rfc 32$/],
    ['unknown', /not counted as dead.*cli\.mjs worker status --rfc 32$/],
    ['needs-person', /session ses_1.*never answer for the person/],
    ['silent', /session ses_1.*cli\.mjs worker ask d14 --rfc 32$/],
    ['ended', /cli\.mjs worker end d14 --rfc 32$/],
    ['lost', /confirms with agentop.*cli\.mjs worker end d14 --rfc 32$/],
  ])('says it for %s', (state, expected) => {
    expect(next(state)).toMatch(expected);
  });

  it('says a worker that is silent after it was asked is silent twice, and is ended', () => {
    expect(next('silent', { asked: true })).toMatch(/silent twice.*cli\.mjs worker end d14 --rfc 32/);
  });
});
