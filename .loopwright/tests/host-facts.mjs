/**
 * What no file that loopwright ships may state: a fact about the host or its
 * language. One kind per way of stating one, with its pattern. This is for the
 * tests, never for hosts: the samples that each pattern has to catch are in
 * host-samples.mjs, one for every spelling that the pattern holds.
 *
 * The engine's own commands are fine, whatever the host: it runs on Node
 * (`node .loopwright/...`, `npm ci --prefix .loopwright`), and so do git and gh.
 * A word that is also a plain English word (fit, make, cargo, yarn, bun) counts
 * only in the shape of a command.
 */

// The analyzer reads these files as text too, and counts what it sees as suppressions.
export const PIECES = { ts: '@ts', eslint: 'eslint', biome: 'biome', v8: 'v8', istanbul: 'istanbul', c8: 'c8' };
const { ts, eslint, biome, v8, istanbul, c8 } = PIECES;

const SUPPRESSIONS = [
  '\\.(?:only|skip)\\b',
  '\\b(?:xit|fit|xdescribe|fdescribe)\\(',
  '\\bas any\\b',
  `${ts}-[a-z-]+`,
  `${eslint}-[a-z-]+`,
  `${biome}-[a-z]+`,
  `(?:${istanbul}|${v8}|${c8})\\s+ignore`,
  '#\\s*type:\\s*ignore',
  '\\bnoqa\\b',
  '//\\s*nolint',
  '\\bt\\.Skip\\b',
  '#\\[ignore\\]',
  '#\\[allow\\(',
  '(?<!\\w)@(?:Disabled|Ignore|SuppressWarnings)\\b',
  'pragma: no cover',
  'catch\\s*\\{\\s*\\}',
  'except:\\s*pass',
];

export const KINDS = [
  {
    kind: 'package manager or script',
    pattern: /\b(?:npm|pnpm)\s+(?!ci --prefix \.loopwright\b)\S+|\b(?:yarn|bun)\s+(?:run|test|exec|install|add|start|build|lint|dev|dlx|workspace|x)\b|\b(?:npx|pnpx|bunx)\s+\S+/g,
  },
  {
    kind: 'test runner, linter or compiler',
    pattern: /\b(?:vitest|jest|mocha|pytest|rspec|phpunit|gradle|mvn|dotnet|tsc|eslint|prettier|ruff|flake8|mypy|pylint|rubocop|clippy|golangci-lint|biome|jscpd)\b/g,
  },
  {
    kind: 'build tool command',
    pattern: /\bmake\s+(?:test|build|lint|check|all|clean|install|ci|fmt|vet)\b|\.\/(?:gradlew|mvnw)\b|\bcargo\s+(?:test|build|check|fmt|run)\b|\bgo\s+(?:test|vet|build)\b/g,
  },
  { kind: 'suppression or skip, as one language spells it', pattern: new RegExp(SUPPRESSIONS.join('|'), 'g') },
  { kind: 'path of the host', pattern: /(?<![\w./-])(?:src|tests?|lib|app|pkg|cmd|internal)\/[\w.*-]*/g },
  { kind: 'file of one language', pattern: /(?<![\w-])[\w-]+\.(?:ts|tsx|js|jsx|go|py|rs|java|kt|rb|php|cs|swift)\b/g },
  {
    kind: 'manifest or config of one ecosystem',
    pattern: /\b(?:package(?:-lock)?\.json|tsconfig[\w.-]*|go\.(?:mod|sum)|Cargo\.(?:toml|lock)|pyproject\.toml|requirements\.txt|pom\.xml|build\.gradle|Gemfile|composer\.json|Makefile)\b/g,
  },
  { kind: 'rule or idiom of one codebase', pattern: /\b(?:money|cents|pure functions?|plain data)\b/gi },
];

/** Every word in `text` that states a fact about a host, as `file:line: word (kind)`. */
export function hostFacts(file, text) {
  return text.split('\n').flatMap((line, index) =>
    KINDS.flatMap(({ kind, pattern }) => [...line.matchAll(pattern)].map(([word]) => `${file}:${index + 1}: ${word.trim()} (${kind})`)),
  );
}
