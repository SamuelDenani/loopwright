/** A finding in the ledger, a refresh and a scan in onboarding: `loop status` and `loop onboard status` each say theirs, in text and in JSON. */
import { describe, it, expect } from 'vitest';
import { RFC } from './ledger-support.mjs';
import { events, taskOf } from './audit-rfc-support.mjs';
import { DONE, T, back, coder } from './ledger-written.mjs';
import { onboarded } from './brief-support.mjs';
import { onboard } from './onboard-support.mjs';
import { callLoop, git, writeFiles } from './support.mjs';

const FINDING = 'src/checkout/place.ts: the total is taken twice';

async function together() {
  const root = await onboarded();
  writeFiles(root, { 'src/billing/a.ts': 'export const a = 1;\n' });
  git(root, 'add', '-A');
  await onboard(root, ['add', 'src/billing/**']);
  await onboard(root, ['refresh', 'catalog']);
  events(root, [
    { type: 'tasks', at: T(1), base: 'main', tasks: [taskOf(61)] },
    { ...coder('d1', 2, 1), step: undefined, fix: 'Fix the total.', finding: FINDING }, back('d1', 3, { ...DONE, commits: ['abc'] }),
  ]);
  return root;
}
const ledger = (root, ...args) => callLoop(['status', '--rfc', String(RFC), ...args], { root });

describe('a finding, a refresh and a scan at once', () => {
  it('shows the finding in the status of the ledger, in text and in JSON, and nothing of onboarding there', async () => {
    const root = await together();
    const text = (await ledger(root)).out;
    expect(text).toContain(`finding "${FINDING}"`);
    expect(text).not.toMatch(/Refresh under way|scanned/);
    expect(JSON.parse((await ledger(root, '--json')).out).tasks[0].findings).toEqual([expect.objectContaining({ line: FINDING })]);
  });

  it('shows the refresh and the scans in the status of onboarding, in text and in JSON, and no finding there', async () => {
    const root = await together();
    const text = (await onboard(root, ['status'])).out;
    expect(text).toMatch(/Refresh under way: .*catalog still needs its report.*still need to be scanned for references to billing\./);
    expect(text).not.toContain(FINDING);
    const json = JSON.parse((await onboard(root, ['status', '--json'])).out);
    expect(json.refresh.catalog).toContain('report');
    expect(json.areas.scans.map(({ to }) => to)).toContain('billing');
    expect(json.next.action).toBe('map');
  });
});
