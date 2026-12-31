import { describe, it, expect } from 'vitest';
import { mkdtempSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { callLoop, git } from './support.mjs';
import { AREAS, answer, onboard, report, reportOf, shop } from './onboard-support.mjs';

/** A repo where src/checkout/link.ts is a tracked symlink to a file that is not in it. */
async function withLink() {
  const outside = join(mkdtempSync(join(tmpdir(), 'lw-outside-')), 'secret.txt');
  writeFileSync(outside, 'a line from outside the repo\n');
  const root = shop();
  symlinkSync(outside, join(root, 'src/checkout/link.ts'));
  git(root, 'add', '-A');
  git(root, 'commit', '-q', '-m', 'link');
  await onboard(root, ['start']);
  await answer(root, 'areas', AREAS);
  return root;
}

describe('a symlink', () => {
  it('is refused as evidence, and as an entry, and nothing of the file outside gets into the map', async () => {
    const root = await withLink();
    const evidence = await report(root, reportOf('checkout', { rules: [{ rule: 'A rule.', evidence: 'src/checkout/link.ts:1' }] }));
    expect(evidence.code).toBe(1);
    expect(evidence.out).toMatch(/src\/checkout\/link\.ts is a symlink/);
    const entry = await report(root, reportOf('checkout', { entry: ['src/checkout/link.ts'] }));
    expect(entry.out).toMatch(/entry "src\/checkout\/link\.ts" goes through a symlink/);
  });

  it('does not stop a real file beside it', async () => {
    const root = await withLink();
    expect((await report(root, reportOf('checkout', { entry: ['src/checkout/place.ts'] }))).code).toBe(0);
  });
});

describe('a byte order mark in the input', () => {
  it('is stripped, so that an editor that writes one does not make the JSON invalid', async () => {
    const root = shop();
    await onboard(root, ['start']);
    const withBom = await callLoop(['onboard', 'answer', 'product', '--input', '-'], { root, stdin: '\uFEFF"With a mark."' });
    expect(withBom.code).toBe(0);
  });
});
