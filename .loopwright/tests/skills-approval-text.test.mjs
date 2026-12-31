/** The line of /execute-issue that fills `text` in the body of `ledger tasks`, taken out of the skill and run against a fake of `text`. */
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it, expect } from 'vitest';
import { read } from './skills-support.mjs';

const LINE = /^node -e '(.*)' <file> (\.loopwright\/tracker)$/m.exec(read('.claude/skills/execute-issue/SKILL.md'));
// A tracker that knows two texts, one with tabs and a line break, and exits 1 for any other ref.
const FAKE = `const [command, ref] = process.argv.slice(2);
const texts = { 61: 'Goal.\\n\\tIndented with a tab.\\n', 's-ab12': 'Second.' };
if (command !== 'text' || !(ref in texts)) { process.stderr.write('no such task'); process.exit(1); }
process.stdout.write(texts[ref]);`;

/** A folder with the fake as the tracker, and the body at `body.json`. */
function shop(tasks) {
  const root = mkdtempSync(join(tmpdir(), 'lw-text-'));
  mkdirSync(join(root, '.loopwright/tracker'), { recursive: true });
  writeFileSync(join(root, '.loopwright/tracker/cli.mjs'), FAKE);
  writeFileSync(join(root, 'body.json'), JSON.stringify({ base: 'main', tasks }));
  return root;
}
const fill = (root) => spawnSync('sh', ['-c', `node -e '${LINE[1]}' body.json ${LINE[2]}`], { cwd: root, encoding: 'utf8' });
const bodyOf = (root) => JSON.parse(readFileSync(join(root, 'body.json'), 'utf8'));

describe('the line that fills the text of each task', () => {
  it('is in the skill, as one line', () => {
    expect(LINE).not.toBeNull();
  });

  it('puts what `text <ref>` prints, byte for byte, in each task, and changes nothing else', () => {
    const root = shop([{ id: 61, title: 'A' }, { id: 's-ab12', title: 'B' }]);
    expect(fill(root).status).toBe(0);
    expect(bodyOf(root)).toEqual({ base: 'main', tasks: [{ id: 61, title: 'A', text: 'Goal.\n\tIndented with a tab.\n' }, { id: 's-ab12', title: 'B', text: 'Second.' }] });
  });

  it('stops at a task that the tracker cannot print, and leaves the body as it was', () => {
    const root = shop([{ id: 61, title: 'A' }, { id: 99, title: 'B' }]);
    const was = readFileSync(join(root, 'body.json'), 'utf8');
    expect(fill(root).status).not.toBe(0);
    expect(readFileSync(join(root, 'body.json'), 'utf8')).toBe(was);
  });
});
