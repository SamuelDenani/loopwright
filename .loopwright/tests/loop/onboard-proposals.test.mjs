import { describe, it, expect } from 'vitest';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { bodyOf, edit, mappedShop, personaOf, personaPath, send } from './personas-support.mjs';

describe('a proposal that somebody edited', () => {
  const PROPOSAL = (root) => join(root, personaPath('checkout', 'builder', 'proposed.md'));

  async function withEditedProposal() {
    const root = await mappedShop();
    await send(root, personaOf(root, 'checkout', 'builder'));
    edit(root);
    await send(root, personaOf(root, 'checkout', 'builder', 'First proposal.'));
    writeFileSync(PROPOSAL(root), `${readFileSync(PROPOSAL(root), 'utf8')}Mine.\n`);
    return root;
  }

  it('is not overwritten: it says to merge it or delete it, and nothing changes', async () => {
    const root = await withEditedProposal();
    const before = readFileSync(PROPOSAL(root), 'utf8');
    const result = await send(root, personaOf(root, 'checkout', 'builder', 'Second proposal.'));
    expect(result.code).toBe(1);
    expect(result.out).toMatch(/REFUSED personas:.*builder\.proposed\.md.*merge it or delete it/);
    expect(readFileSync(PROPOSAL(root), 'utf8')).toBe(before);
  });

  it('is replaced as before when nobody touched it, and again once the edited one is gone', async () => {
    const root = await mappedShop();
    await send(root, personaOf(root, 'checkout', 'builder'));
    edit(root);
    await send(root, personaOf(root, 'checkout', 'builder', 'First proposal.'));
    await send(root, personaOf(root, 'checkout', 'builder', 'Second proposal.'));
    expect(readFileSync(PROPOSAL(root), 'utf8')).toContain('Second proposal.');
    writeFileSync(PROPOSAL(root), 'Mine.\n');
    rmSync(PROPOSAL(root));
    expect((await send(root, personaOf(root, 'checkout', 'builder', 'Third proposal.'))).code).toBe(0);
    expect(readFileSync(PROPOSAL(root), 'utf8')).toContain('Third proposal.');
  });

  it('is kept when the file takes the new text meanwhile, and the person is told', async () => {
    const root = await withEditedProposal();
    writeFileSync(join(root, personaPath('checkout', 'builder')), `${bodyOf(root, 'checkout', 'builder', 'Third.')}\n`);
    const result = await send(root, personaOf(root, 'checkout', 'builder', 'Third.'));
    expect(result.code).toBe(0);
    expect(readFileSync(PROPOSAL(root), 'utf8')).toContain('Mine.');
    expect(result.out).toMatch(/proposal.*edited.*kept/i);
  });
});
