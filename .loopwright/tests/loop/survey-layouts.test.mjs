import { describe, it, expect } from 'vitest';
import { byId, numbered, surveyOf } from './survey-support.mjs';

describe('survey of a Maven or Gradle layout', () => {
  const acme = 'src/main/java/com/acme';
  const java = {
    ...numbered(`${acme}/core`, 20, '.java'), ...numbered(`${acme}/web`, 25, '.java'), ...numbered(`${acme}/db`, 3, '.java'),
    ...numbered('src/test/java/com/acme/core', 4, 'Test.java'), ...numbered('src/test/java/com/acme/web', 2, 'Test.java'),
    'src/test/java/com/acme/db/DbTest.java': 'class DbTest {}\n',
    'src/main/resources/app.properties': 'a=1\n',
  };

  it('opens the one folder that holds everything, however deep it is, and not three levels only', () => {
    const result = surveyOf(java);
    expect(result.areas.map(({ id }) => id)).toEqual(['core', 'web']);
    expect(result.unplaced).toHaveLength(3);
  });

  it('joins the tests of src/test with the same path below it', () => {
    const { areas } = surveyOf(java);
    expect(byId({ areas }).core.paths).toEqual([`${acme}/core/**`, 'src/test/java/com/acme/core/**']);
    expect(byId({ areas }).web.paths).toEqual([`${acme}/web/**`, 'src/test/java/com/acme/web/**']);
  });
});

describe('survey of a folder with a name that no area path can have', () => {
  it('does not stop, proposes the other folders and names the one it left out', () => {
    const result = surveyOf({ ...numbered('src/ok', 25, '.py'), ...numbered('src/{{name}}', 25, '.py') });
    expect(result.areas.map(({ id }) => id)).toEqual(['ok']);
    expect(result.unplaced).toContain('src/{{name}}/f1.py');
    expect(result.notes.join('\n')).toMatch(/src\/\{\{name\}\} is not proposed/);
  });
});

describe('survey at the edges of its rules', () => {
  const ids = (files) => surveyOf(files).areas.map(({ id }) => id);

  it('takes a folder of five source files and leaves one of four', () => {
    const result = surveyOf({ ...numbered('src/big', 35, '.ts'), ...numbered('src/five', 5, '.ts'), ...numbered('src/four', 4, '.ts') });
    expect(result.areas.map(({ id }) => id)).toEqual(['big', 'five']);
    expect(result.unplaced).toHaveLength(4);
  });

  it('proposes folders from 40 source files and one area below', () => {
    expect(ids({ ...numbered('src/a', 20, '.ts'), ...numbered('src/b', 20, '.ts') })).toEqual(['a', 'b']);
    expect(ids({ ...numbered('src/a', 20, '.ts'), ...numbered('src/b', 19, '.ts') })).toEqual(['main']);
  });

  it('takes manifests that were only found when they hold half of the source, and not when they hold less', () => {
    const manifests = { 'a/package.json': { name: 'a' }, 'b/package.json': { name: 'b' } };
    expect(ids({ ...manifests, ...numbered('a', 3, '.ts'), ...numbered('b', 3, '.ts'), ...numbered('tools', 6, '.ts') })).toEqual(['a', 'b']);
    expect(ids({ ...manifests, ...numbered('a', 3, '.ts'), ...numbered('b', 2, '.ts'), ...numbered('tools', 6, '.ts') })).toEqual(['main']);
  });
});
