import { describe, it, expect } from 'vitest';
import { mkdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { knownFiles } from '../../loop/lib/tracked.mjs';
import { pathProblems } from '../../loop/lib/persona-paths.mjs';
import { makeRepo } from './support.mjs';

const lines = (count) => Array.from({ length: count }, (_, index) => `line ${index + 1}`).join('\n');
const root = makeRepo({
  'src/checkout/place-order.ts': `${lines(5)}\n`,
  'src/checkout/totals.ts': 'export const a = 1;\n',
  'src/shared/money.ts': 'export type Cents = number;\n',
  'src/cart/cart.ts': 'export const cart = [];\n',
  'tests/checkout/place.test.ts': 'test("x", () => {});\n',
  'docs/guide.md': '# guide\n',
  'internal/orders/handler.go': 'package orders\n',
  'go.mod': 'module shop\n',
  Makefile: 'all:\n\techo\n',
  'package.json': '{}\n',
  '.gitignore': 'build/\n',
});
// Git knows a file that is not committed yet, and not one that is ignored. A link is a link.
mkdirSync(join(root, 'internal/new'), { recursive: true });
mkdirSync(join(root, '.loopwright'), { recursive: true });
mkdirSync(join(root, 'build'), { recursive: true });
writeFileSync(join(root, 'internal/new/n.go'), 'package n\n');
writeFileSync(join(root, '.loopwright/map.yml'), 'version: 1\n');
writeFileSync(join(root, 'build/out.js'), 'x\n');
symlinkSync('guide.md', join(root, 'docs/link.md'));
const tracked = knownFiles(root);
const problems = (text) => pathProblems(text, { root, tracked });

// Each row is a token as a persona might write it, in a sentence. `bad` is the number of problems.
const ROWS = [
  ['a file', 'Everything starts in src/checkout/place-order.ts here.', 0],
  ['a folder with its slash', 'Your ground is src/checkout/ and nothing else.', 0],
  ['a folder', 'Your ground is `src/checkout`.', 0],
  ['a folder glob', 'It owns `src/checkout/**`.', 0],
  ['a glob with a wildcard', 'The specs are `src/**/*.ts`.', 0],
  ['a glob that matches nothing', 'It owns `src/nothing/**`.', 1],
  ['a file that is not there', 'Look at src/checkout/gone.ts first.', 1],
  ['a line that exists', 'It is at src/checkout/place-order.ts:2.', 0],
  ['a line and a column', 'It is at src/checkout/place-order.ts:2:5.', 0],
  ['a line past the end', 'It is at src/checkout/place-order.ts:99.', 1],
  ['a line of a file that is not there', 'It is at src/checkout/gone.ts:3.', 1],
  ['a file with no extension that is tracked', 'The rules are in Makefile:1.', 0],
  ['a host and a port', 'The server listens on localhost:3000, or example.com:443.', 0],
  ['a time', 'The job runs at 12:30.', 0],
  ['a URL with a path of the repo in it', 'See https://github.com/x/y/blob/main/src/gone.ts for it.', 0],
  ['an import path of Go', 'It imports github.com/x/y and nothing else.', 0],
  ['an import path of Go that ends like a file', 'It imports github.com/x/y.go and nothing else.', 0],
  ['a scoped package', 'It uses @scope/pkg and @scope/pkg/src/gone.ts.', 0],
  ['a command with its arguments', 'Prove it with `go test ./...`.', 0],
  ['a command in plain text', 'Prove it with go test ./... and then stop.', 0],
  ['a Go package pattern that exists', 'Run go test ./internal/orders/... after a change.', 0],
  ['a Go package pattern that does not, in prose', 'Run go test ./internal/missing/... after a change.', 0],
  ['a package pattern in backticks that is not there', 'Run `./internal/missing/...` after a change.', 1],
  ['and/or', 'It is built and/or reviewed, over TCP/IP, with I/O.', 0],
  ['a route', 'It serves GET /api/orders and /src/checkout.', 0],
  ['a version', 'It needs v1.2.3 or 2.0.', 0],
  ['a placeholder', 'The file is src/<area>/gone.ts.', 0],
  ['a bare file name', 'Everything starts in place-order.ts, and in Node.js.', 0],
  ['a branch and a pair of words in prose', 'The branch is feature/foo, a client/server contract, and test/prod.', 0],
  ['a file in a folder that was never there', 'The output is dist/index.js.', 1],
  ['a folder of nowhere with a file', 'See ghost/dir/file.ts.', 1],
  ['a nested folder of nowhere', 'See pkg/ghost/thing.go.', 1],
  ['a folder of another layout', 'See src/payment/handler.go.', 1],
  ['a word pair in backticks whose folder is not there', 'It is the `client/server` contract.', 0],
  ['a folder in backticks that is not there, with the first folder in the repo', 'Look in `src/ghost`.', 1],
  ['a file that is new and not committed', 'See internal/new/n.go and internal/new/n.go:1.', 0],
  ['a file of the loop that is not committed', 'The map is .loopwright/map.yml.', 0],
  ['a file that git ignores', 'The output is build/out.js.', 1],
  ['a link that leads somewhere', 'See docs/link.md, and docs/link.md:1.', 1],
  ['an absolute path', 'See /Users/x/repo/src/a.ts.', 1],
  ['a path from the home folder', 'See ~/code/x.ts.', 1],
  ['a path that climbs out', 'See ../other/x.ts and src/../x.ts.', 2],
  ['a route that is not a path', 'It serves /api/orders and /health.', 0],
  ['a path ending in an ellipsis', 'It owns src/checkout/\u2026 and src/checkout/....', 0],
  ['a folder with an ellipsis, in backticks, not there', 'It owns `src/ghost/...`.', 1],
  ['a GitHub line anchor that exists', 'See src/checkout/place-order.ts#L2.', 0],
  ['a GitHub line anchor past the end', 'See src/checkout/place-order.ts#L99.', 1],
  ['a path that starts with ./', 'Money is in ./src/shared/money.ts.', 0],
  ['a path ending a sentence', 'Money is in src/shared/money.ts.', 0],
  ['a path in bold', 'Money is in **src/shared/money.ts**.', 0],
  ['a link that is good', 'See [money](src/shared/money.ts).', 0],
  ['a link that is not', 'See [money](src/gone.ts).', 1],
  ['a flag, a variable and a command that runs a script', 'Run npm run db:test with --config=src/gone.json under $HOME/src/gone.ts.', 0],
  ['a path in a block of code', 'Fine.\n```\ncat src/gone.ts\n```\nStill fine.', 0],
  ['a doc that is not there', 'Read docs/missing.md first.', 1],
  ['two bad ones in one line', 'See src/gone.ts and src/shared/gone.ts.', 2],
];

describe('the paths that a persona names', () => {
  it('has at least 25 cases', () => {
    expect(ROWS.length).toBeGreaterThanOrEqual(25);
  });

  it.each(ROWS)('%s', (_, text, bad) => {
    expect(problems(text)).toHaveLength(bad);
  });

  it('names the line of the text and the path, so that it is fixed in one go', () => {
    expect(problems('fine\nSee src/gone.ts.\nfine')).toEqual([expect.stringMatching(/^line 2: .*src\/gone\.ts.* does not exist/)]);
    expect(problems('Look at src/checkout/place-order.ts:99.')).toEqual([expect.stringContaining('no line 99')]);
  });

  it('says to write a path from the root of the repo when it is absolute, from home, or climbs out', () => {
    for (const text of ['See /Users/x/repo/src/a.ts.', 'See ~/code/x.ts.', 'See ../x.ts.']) expect(problems(text)[0]).toMatch(/from the root of the repo/);
  });

  it('says each path once however often it is named', () => {
    expect(problems('src/gone.ts, src/gone.ts, src/gone.ts')).toHaveLength(1);
  });
});
