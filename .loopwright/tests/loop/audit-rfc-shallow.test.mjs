/** `loop audit --rfc` in a shallow clone: its first commit looks like one that added the whole tree, and the audit must not take that for what the merge did. */
import { describe, it, expect, beforeAll } from 'vitest';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { onboarded } from './brief-support.mjs';
import { lines } from './audit-support.mjs';
import { MERGE_61, T, events, forRfc, merged, taskOf } from './audit-rfc-support.mjs';
import { git } from './support.mjs';

beforeAll(() => onboarded().then(() => undefined), 60_000);

/** A clone of a repo whose last commit is the merge of task 61, cut to that one commit, with the ledger of the RFC. */
async function shallow(files) {
  const root = await onboarded();
  const commit = merged(root, MERGE_61);
  const clone = join(mkdtempSync(join(tmpdir(), 'lw-shallow-')), 'clone');
  git(tmpdir(), 'clone', '-q', '--depth', '1', `file://${root}`, clone);
  // The ledger of a clone is named after its origin, and the one that the tests write is named after the folder.
  git(clone, 'remote', 'remove', 'origin');
  events(clone, [{ type: 'tasks', at: T(1), base: 'main', tasks: [taskOf(61)] }, { type: 'merged', at: T(2), task: 61, pr: 70, commit, ...(files ? { files } : {}) }]);
  return { clone, commit };
}

describe('the merge commit at the edge of a shallow clone', () => {
  it('is not known to have changed every file: the audit says that this clone cannot tell, and what to run', async () => {
    const { clone, commit } = await shallow();
    const found = lines(await forRfc(clone));
    expect(found.filter((line) => line.startsWith('RFC outside'))).toEqual([]);
    expect(found.filter((line) => line.startsWith('RFC unknown'))).toEqual([
      `RFC unknown #61: its merge commit ${commit} is where this shallow clone starts, so it cannot tell what the commit changed. Fix: git fetch --unshallow, then audit again`,
    ]);
  });

  it('is read from the files recorded with the merge, and a NOTE says that the clone cannot tell', async () => {
    const { clone, commit } = await shallow(['src/checkout/ok.ts', 'src/catalog/y.ts']);
    const found = lines(await forRfc(clone));
    expect(found.filter((line) => line.startsWith('RFC outside'))).toEqual([expect.stringContaining('changed src/catalog/y.ts, outside its paths')]);
    expect(found.filter((line) => line.startsWith('NOTE merge'))).toEqual([
      `NOTE merge #61: its merge commit ${commit} is where this shallow clone starts, so it cannot tell what the commit changed; the audit read the files recorded with the merge. Run git fetch --unshallow to read the commit.`,
    ]);
  });
});
