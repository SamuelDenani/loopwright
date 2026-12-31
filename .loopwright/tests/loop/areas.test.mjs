import { describe, it, expect } from 'vitest';
import { areasFromDirs, idsFor } from '../../loop/lib/areas.mjs';

describe('ids of areas', () => {
  it('numbers the folders whose whole path makes the same name', () => {
    expect(idsFor(['a b/util', 'a-b/util', 'lib/other'])).toEqual(['a-b-util', 'a-b-util-2', 'other']);
  });

  it('gives a name to a folder whose own name has no letter or digit in it, and numbers the second', () => {
    expect(idsFor(['\u65e5\u672c', 'lib/api'])).toEqual(['area', 'api']);
    expect(idsFor(['\u65e5\u672c', '\u4e2d\u6587'])).toEqual(['area', 'area-2']);
    expect(idsFor(['src/\u65e5\u672c', 'lib/\u65e5\u672c'])).toEqual(['src', 'lib']);
  });
});

describe('areas from folders', () => {
  it('keeps the first of two folders that a case-insensitive disk would make one, and says so', () => {
    const { areas, notes } = areasFromDirs(['Pkg/a', 'pkg/a', 'pkg/b'], 'workspace', []);
    expect(areas.map(({ dir }) => dir)).toEqual(['Pkg/a', 'pkg/b']);
    expect(notes).toEqual(['pkg/a is not proposed: it overlaps Pkg/a, which comes first.']);
  });

  it('does the same for two spellings of one accent', () => {
    const { areas, notes } = areasFromDirs(['caf\u00e9/a', 'cafe\u0301/a'], 'workspace', []);
    expect(areas).toHaveLength(1);
    expect(notes).toHaveLength(1);
  });

  it('does not propose a folder that the two path forms cannot write, and names it', () => {
    const { areas, notes } = areasFromDirs(['templates/{{name}}', 'src/ok'], 'folder', []);
    expect(areas.map(({ dir }) => dir)).toEqual(['src/ok']);
    expect(notes).toEqual(['templates/{{name}} is not proposed: its name cannot be written as an area path (`* ? { }`, a backslash or a leading `!`). Its files are unplaced.']);
  });

  it('gives a test folder to neither of two areas that have the same folder name', () => {
    const { areas } = areasFromDirs(['apps/utils', 'libs/utils'], 'workspace', ['tests/utils/a.test.ts', 'tests/utils.test.ts']);
    expect(areas.map(({ paths }) => paths)).toEqual([['apps/utils/**'], ['libs/utils/**']]);
  });

  it('joins the tests of src/test to the area of src/main that has the same path below it', () => {
    const tests = ['src/test/java/com/acme/core/A.java', 'src/test/java/com/acme/web/B.java', 'mod/src/test/kotlin/x/C.kt'];
    const { areas } = areasFromDirs(['src/main/java/com/acme/core', 'src/main/java/com/acme/db', 'mod/src/main/kotlin/x'], 'folder', tests);
    expect(areas.map(({ paths }) => paths)).toEqual([
      ['src/main/java/com/acme/core/**', 'src/test/java/com/acme/core/**'],
      ['src/main/java/com/acme/db/**'],
      ['mod/src/main/kotlin/x/**', 'mod/src/test/kotlin/x/**'],
    ]);
  });
});
