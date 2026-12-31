import { describe, it, expect } from 'vitest';
import { existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { callLoop, git, makeRepo } from './support.mjs';
import { numbered, surveyOf } from './survey-support.mjs';
import vitest from '../../scripts/adapters/vitest.mjs';

const GATE = { collectors: { tests: { adapter: 'vitest' }, audit: { adapter: 'unconfigured' } }, sources: { extensions: ['.ts', '.tsx'] } };

describe('survey of what a repo already has', () => {
  const files = {
    'CLAUDE.md': '# root\n',
    'src/auth/CLAUDE.md': '# auth\n',
    '.claude/agents/reviewer.md': 'You review.\n',
    '.claude/hooks/a.py': 'x = 1\n',
    'package-lock.json': '{}',
    'svc/go.sum': '',
    'Cargo.lock': '',
    '.loopwright/scripts/a.mjs': 'export {}\n',
    'vendor/lib/x.go': 'package x\n',
    'node_modules/dep/index.js': 'x\n',
    ...numbered('src/auth', 3, '.ts'),
  };

  it('lists the CLAUDE.md files, the agents of its own and the lockfiles as shared files', () => {
    const result = surveyOf(files);
    expect(result.claudeMd).toEqual(['CLAUDE.md', 'src/auth/CLAUDE.md']);
    expect(result.agents).toEqual(['.claude/agents/reviewer.md']);
    expect(result.shared).toEqual(['Cargo.lock', 'package-lock.json', 'svc/go.sum']);
  });

  it('leaves out .loopwright, .claude and what is vendored', () => {
    const result = surveyOf(files);
    expect(result.areas).toMatchObject([{ paths: ['**'], sourceFiles: 3 }]);
    expect(result.languages).toEqual([{ name: 'TypeScript', files: 3 }]);
  });
});

describe('survey with and without a gate', () => {
  const py = numbered('shop/api', 8, '.py');

  it('proposes areas and languages in a Python repo with no gate, with null commands', () => {
    const result = surveyOf({ ...py, ...numbered('shop/db', 8, '.py'), ...numbered('shop/go', 1, '.go') });
    expect(result.gate).toEqual({ present: false });
    expect(result.commands).toBeNull();
    expect(result.languages).toEqual([{ name: 'Python', files: 16 }, { name: 'Go', files: 1 }]);
    expect(result.notes.join('\n')).toMatch(/no gate was found/i);
  });

  it('takes the languages and the commands from the config when there is a gate', () => {
    const result = surveyOf({ ...py, '.loopwright/config.json': GATE });
    expect(result.gate).toEqual({ present: true });
    expect(result.commands).toEqual({ tests: vitest.defaultCommand });
    expect(result.languages).toEqual([{ name: 'TypeScript', files: 0 }]);
    expect(result.notes.join('\n')).not.toMatch(/no gate/i);
  });
});

const root = () => makeRepo({ ...numbered('src/auth', 6, '.py'), ...numbered('src/db', 6, '.py'), 'src/x.py': '', ...numbered('src/misc', 40, '.py') });

describe('loop survey', () => {
  it('prints each area with its paths and stack, and what is unplaced', async () => {
    const { code, out } = await callLoop(['survey'], { root: root() });
    expect(code).toBe(0);
    expect(out).toMatch(/^- auth \(Python, 6 source files\)\n\s+src\/auth\/\*\*/m);
    expect(out).toMatch(/no gate was found/i);
    expect(out).toMatch(/unplaced/i);
  });

  it('shows the twelve biggest folders of the unplaced files, and says how many it left out', async () => {
    const lone = Object.fromEntries(Array.from({ length: 15 }, (_, index) => [`d${index}/a.py`, 'x = 1\n']));
    const { out } = await callLoop(['survey'], { root: makeRepo({ ...numbered('src/auth', 30, '.py'), ...numbered('src/db', 30, '.py'), ...lone }) });
    expect(out.match(/^ {2}d\d+ \(1 file\)$/gm)).toHaveLength(12);
    expect(out).toMatch(/^ {2}and 3 more folders, with --json$/m);
  });

  it('prints the same facts as json with --json', async () => {
    const repo = root();
    const { code, out } = await callLoop(['survey', '--json'], { root: repo });
    expect(code).toBe(0);
    expect(Object.keys(JSON.parse(out)).sort()).toEqual(
      ['agents', 'areas', 'claudeMd', 'commands', 'gate', 'languages', 'notes', 'shared', 'unplaced', 'unplacedTests'],
    );
    expect(JSON.parse(out).areas.map(({ id }) => id)).toEqual(['auth', 'db', 'misc']);
  });

  it('writes nothing', async () => {
    const repo = root();
    await callLoop(['survey'], { root: repo });
    await callLoop(['survey', '--json'], { root: repo });
    expect(git(repo, 'status', '--porcelain')).toBe('');
    expect(existsSync(join(repo, '.loopwright'))).toBe(false);
  });

});

describe('loop survey, when it cannot or will not run', () => {
  it('could not run outside a git repo, and says so', async () => {
    const { code, out } = await callLoop(['survey'], { root: mkdtempSync(join(tmpdir(), 'lw-nogit-')) });
    expect(code).toBe(2);
    expect(out).toMatch(/git/i);
  });

  it('refuses an argument it does not know', async () => {
    const { code, out } = await callLoop(['survey', '--areas'], { root: root() });
    expect(code).toBe(2);
    expect(out).toMatch(/--areas/);
  });
});
