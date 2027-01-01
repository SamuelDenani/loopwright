import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { checkNote, formatNote } from '../../.changeset/note.mjs';
import changelog from '../../.changeset/changelog.mjs';
import { plannedRelease } from '../../.changeset/release.mjs';

const repo = fileURLToPath(new URL('../../', import.meta.url));

describe('release note format', () => {
  it('accepts a feat or a fix, a translation and a breaking line', () => {
    const note = 'feat: The gate names the file that broke it.\npt: O portão diz qual arquivo quebrou.\nbreaking: Rename the key.';
    expect(checkNote(note)).toEqual(note.split('\n'));
  });

  it.each([
    ['no type', 'The gate names the file.'],
    ['another type', 'chore: Update dependencies.'],
    ['an empty sentence', 'fix: '],
    ['a sentence over 12 words', 'feat: one two three four five six seven eight nine ten eleven twelve thirteen.'],
    ['a free second line', 'feat: The gate names the file.\nSee the docs.'],
    ['nothing at all', '  \n'],
  ])('refuses a note with %s', (_name, note) => {
    expect(() => checkNote(note)).toThrow();
  });

  it('becomes one list item, with the other lines indented under it', () => {
    expect(formatNote('feat: Half screen.\npt: Meia tela.')).toBe('- feat: Half screen.\n  pt: Meia tela.');
  });

  it('names the changeset that changesets has to stop on', async () => {
    await expect(changelog.getReleaseLine({ id: 'brave-cats', summary: 'stuff' })).rejects.toThrow(/brave-cats/);
  });

  it('adds no line for an updated dependency', async () => {
    expect(await changelog.getDependencyReleaseLine()).toBe('');
  });
});

describe('plannedRelease', () => {
  const log = [
    '# loopwright', '', '## 0.3.0', '', '### Minor Changes', '', '- feat: Newer.', '',
    '## 0.2.0', '', '### Minor Changes', '', '- feat: Older.', '  pt: Mais antiga.', '',
  ].join('\n');

  it('plans nothing while there is no changelog, whatever package.json says', () => {
    expect(plannedRelease({ version: '0.2.0', changelog: null })).toBe(null);
  });

  it('plans nothing for a version the changelog does not describe', () => {
    expect(plannedRelease({ version: '0.4.0', changelog: log })).toBe(null);
    expect(plannedRelease({ version: '0.2', changelog: log })).toBe(null);
  });

  it('takes only the notes of the current version', () => {
    expect(plannedRelease({ version: '0.3.0', changelog: log })).toEqual({
      tag: 'v0.3.0', notes: '### Minor Changes\n\n- feat: Newer.',
    });
    expect(plannedRelease({ version: '0.2.0', changelog: log }).notes).toMatch(/- feat: Older\.\n {2}pt: Mais antiga\.$/);
  });

  it('plans nothing when an earlier push already described the version', () => {
    const reworded = log.replace('Newer', 'Newest');
    expect(plannedRelease({ version: '0.3.0', changelog: reworded, before: log })).toBe(null);
    const older = log.replace(/## 0\.3\.0[\s\S]*(?=## 0\.2\.0)/, '');
    expect(plannedRelease({ version: '0.3.0', changelog: log, before: older }).tag).toBe('v0.3.0');
  });

  it.each(['free text', '    pt: Indented too far.', '* feat: Another bullet.'])('refuses "%s" among the notes', (line) => {
    const changelog = `## 0.2.0\n\n- feat: Fine.\n${line}\n`;
    expect(() => plannedRelease({ version: '0.2.0', changelog })).toThrow();
  });

  it('refuses a section with no notes, or with one out of format', () => {
    expect(() => plannedRelease({ version: '0.2.0', changelog: '## 0.2.0\n\n### Minor Changes\n' })).toThrow(/0\.2\.0/);
    expect(() => plannedRelease({ version: '0.2.0', changelog: '## 0.2.0\n\n- feat: Fine.\n- stuff\n' })).toThrow();
  });
});

// The release workflow runs after the merge. These say it in the PR instead.
describe('what this repo has written', () => {
  it('has every pending changeset in the format', () => {
    const dir = join(repo, '.changeset');
    const pending = readdirSync(dir).filter((f) => f.endsWith('.md') && f !== 'README.md');
    const broken = pending.filter((f) => {
      const summary = readFileSync(join(dir, f), 'utf8').replace(/^---\n[\s\S]*?\n---\n/, '');
      try { return !checkNote(summary); } catch { return true; }
    });
    expect(broken).toEqual([]);
  });

  it('has a changelog the release can be cut from', () => {
    const { version } = JSON.parse(readFileSync(join(repo, 'package.json'), 'utf8'));
    const path = join(repo, 'CHANGELOG.md');
    const changelogText = existsSync(path) ? readFileSync(path, 'utf8') : null;
    expect(() => plannedRelease({ version, changelog: changelogText })).not.toThrow();
  });
});

describe('the note of workers by themselves', () => {
  const text = readFileSync(join(repo, '.changeset/workers-by-itself.md'), 'utf8').replace(/^---\n[\s\S]*?\n---\n/, '');

  it('is in the format, a feat, with a breaking line that says the default changed and how to turn it off', () => {
    const lines = checkNote(text);
    expect(lines[0]).toMatch(/^feat: /);
    const breaking = lines.find((line) => line.startsWith('breaking: '));
    expect(breaking).toMatch(/Agentistics/);
    expect(breaking).toContain('workers.provider: subagent');
  });
});

describe('the note of the board and issues together', () => {
  const text = readFileSync(join(repo, '.changeset/board-and-issues-together.md'), 'utf8').replace(/^---\n[\s\S]*?\n---\n/, '');

  it('is a feat with its pt line and no breaking line, in two lines', () => {
    const lines = checkNote(text);
    expect(lines[0]).toMatch(/^feat: /);
    expect(lines.some((line) => line.startsWith('pt: '))).toBe(true);
    expect(lines.some((line) => line.startsWith('breaking: '))).toBe(false);
    expect(lines).toHaveLength(2);
  });
});
