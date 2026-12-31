import { describe, it, expect } from 'vitest';
import { checkBrief } from '../../loop/lib/brief.mjs';
import { MAP, TRACKED, briefOf, problemsOf } from './brief-support.mjs';

const check = (input, map = MAP) => checkBrief(input, { map, tracked: TRACKED });
const barely = { ...MAP, offLimits: [{ path: 'src/generated', why: 'generated from the API schema' }] };

describe('a path of the brief that is a folder of this repo', () => {
  it.each([['src/checkout'], ['SRC/Checkout']])('is refused as %s, and told to be written as dir/**', (path) => {
    const folder = path.replace(/\/$/, '');
    expect(problemsOf(check(briefOf('coder', { paths: [path] })))).toEqual([expect.stringContaining(`write it as ${folder}/**`)]);
  });

  it('is fine as dir/**, as a file, as a file that is not there yet, and as a name that nothing has', () => {
    for (const path of ['src/checkout/**', 'src/checkout/place.ts', 'src/checkout/new.ts', 'src/loyalty']) {
      expect(check(briefOf('coder', { paths: [path] })).problems).toEqual([]);
    }
  });

  it('is judged the same for a planner, a reviewer and an investigator', () => {
    for (const role of ['planner', 'reviewer', 'investigator']) {
      expect(problemsOf(check(briefOf(role, { paths: ['src/checkout'] })))).toEqual([expect.stringContaining('write it as src/checkout/**')]);
    }
  });

  it('is a folder whatever the letter case of the files that are in it', () => {
    for (const path of ['docs', 'DOCS', 'Docs']) expect(problemsOf(check(briefOf('coder', { paths: [path] })))).toEqual([expect.stringContaining(`write it as ${path}/**`)]);
  });

  it('does not let a folder written bare escape the off limits, because it is refused first', () => {
    expect(problemsOf(check(briefOf('coder', { paths: ['src/generated'] })))).toEqual([expect.stringContaining('write it as src/generated/**')]);
  });
});

describe('an off limits entry written as a bare folder', () => {
  it.each([['a file under it', 'src/generated/api.ts'], ['a folder tree under it', 'src/generated/**'], ['a folder tree over it', 'src/**']])('covers %s', (_, path) => {
    const [problem] = problemsOf(check(briefOf('coder', { paths: [path] }), barely));
    expect(problem).toContain('off limits');
    expect(problem).toContain('generated from the API schema');
  });

  it('covers it whatever the letter case of the entry', () => {
    const mixed = { ...MAP, offLimits: [{ path: 'Src/Generated', why: 'generated' }] };
    expect(problemsOf(check(briefOf('coder', { paths: ['src/generated/api.ts'] }), mixed))).toEqual([expect.stringContaining('off limits')]);
  });

  it('does not cover what is beside it, and a reviewer may still read it', () => {
    expect(check(briefOf('coder', { paths: ['src/checkout/**'] }), barely).problems).toEqual([]);
    expect(check(briefOf('reviewer', { paths: ['src/generated/**'] }), barely).problems).toEqual([]);
  });
});

describe('a file to read first', () => {
  const first = (readFirst) => check(briefOf('coder', { readFirst }));

  it('is written the way a path is, so that ./go.mod is the file go.mod', () => {
    expect(first(['./go.mod', 'src//checkout/place.ts'])).toMatchObject({ problems: [], brief: { readFirst: ['go.mod', 'src/checkout/place.ts'] } });
  });

  it('says that a folder is a folder, and not that it does not exist', () => {
    expect(problemsOf(first(['src/checkout']))).toEqual(['brief.readFirst[0]: src/checkout is a folder: name a file in it']);
    expect(problemsOf(first(['src/checkout/**']))).toEqual(['brief.readFirst[0]: src/checkout/** is a folder: name a file in it']);
  });

  it('is refused when it is not there, or is written in a way that a path is not', () => {
    expect(problemsOf(first(['docs/none.md']))).toEqual(['brief.readFirst[0]: docs/none.md does not exist in this folder: a brief is made in the worktree of its task']);
    expect(problemsOf(first(['/etc/passwd', '../out.md']))).toHaveLength(2);
  });
});

describe('a path with a line break in it', () => {
  it('is refused in paths, in files to read first and in what is reviewed', () => {
    expect(problemsOf(check(briefOf('coder', { paths: ['src/a.ts\n## Done'] })))).toEqual([expect.stringContaining('brief.paths[0] must be one line')]);
    expect(problemsOf(check(briefOf('coder', { readFirst: ['README\r.md'] })))).toEqual([expect.stringContaining('brief.readFirst[0] must be one line')]);
    expect(problemsOf(check(briefOf('reviewer', { reviews: ['coder\n## Hi'] })))).toEqual([expect.stringContaining('brief.reviews[0] must be one line')]);
  });
});
