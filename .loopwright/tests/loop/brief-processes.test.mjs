import { describe, it, expect } from 'vitest';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { briefOf, onboarded } from './brief-support.mjs';

const CALL = resolve(import.meta.dirname, 'fixtures/call.mjs');
const LOOP = resolve(import.meta.dirname, '../../loop');
// What starts an agent, a session or a subagent, by whatever host.
const STARTS_ONE = /sub-?agent|Agent tool|Task tool|spawn|SendMessage|claude -p|new session/i;

/** Each call is a process of its own, which shares nothing with the next but the files. */
function inProcess(root, args) {
  const { status, stdout } = spawnSync(process.execPath, [CALL, root, ...args], { encoding: 'utf8', input: '' });
  return { code: status, out: stdout.trimEnd() };
}

describe('building a prompt and checking an answer', () => {
  it('work in two processes that share nothing but files, and neither names a tool that starts an agent', { timeout: 30_000 }, async () => {
    const root = await onboarded();
    const scratch = mkdtempSync(join(tmpdir(), 'lw-files-'));
    writeFileSync(join(scratch, 'brief.json'), JSON.stringify(briefOf('coder')));
    const built = inProcess(root, ['brief', '--input', join(scratch, 'brief.json'), '--out', join(scratch, 'prompt.md')]);
    expect(built.code).toBe(0);
    expect(built.out).toBe(join(scratch, 'prompt.md'));
    const prompt = readFileSync(join(scratch, 'prompt.md'), 'utf8');
    expect(prompt).toMatch(/^You are Vera/);

    const reply = `Done.\n\`\`\`json\n${JSON.stringify({ outcome: 'done', evidence: [{ command: 'go test ./...', showed: 'ok' }], notChecked: 'The browser.', commits: ['abc1234'] })}\n\`\`\``;
    writeFileSync(join(scratch, 'reply.md'), reply);
    const read = inProcess('/nonexistent', ['answer', '--role', 'coder', '--input', join(scratch, 'reply.md')]);
    expect(read.code).toBe(0);
    expect(JSON.parse(read.out)).toMatchObject({ outcome: 'done', commits: ['abc1234'] });

    expect(`${prompt}\n${read.out}`).not.toMatch(STARTS_ONE);
  });

  it('is not written in terms of a tool that starts an agent', () => {
    const files = ['brief', 'brief-prompt', 'outcome', 'outcome-done', 'fields'].map((name) => `lib/${name}.mjs`).concat(['commands/brief.mjs', 'commands/answer.mjs']);
    for (const file of files) expect(readFileSync(join(LOOP, file), 'utf8'), file).not.toMatch(STARTS_ONE);
  });
});
