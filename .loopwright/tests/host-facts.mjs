/**
 * What no file that loopwright ships may state: a fact about the host or its
 * language. One kind per way of stating one, each with a pattern and a sample
 * that the pattern has to catch. This is for the tests, never for hosts.
 *
 * The engine's own commands are fine, whatever the host: it runs on Node
 * (`node .loopwright/...`, `npm ci --prefix .loopwright`), and so do git and gh.
 */

// The analyzer reads this file as text too, and counts what it sees as suppressions.
const [tsPrefix, eslint, biome] = ['@ts', 'eslint', 'biome'];

export const KINDS = [
  {
    kind: 'package manager or script',
    pattern: /\b(?:npm|pnpm|yarn|bun|npx|pnpx|bunx)\s+(?!ci --prefix \.loopwright\b)\S+/g,
    sample: 'Run npm run lint before you commit.',
  },
  {
    kind: 'test runner, linter or compiler',
    pattern: /\b(?:vitest|jest|mocha|pytest|rspec|phpunit|cargo|gradle|mvn|dotnet|tsc|eslint|prettier|ruff|flake8|mypy|pylint|rubocop|clippy|golangci-lint|biome|jscpd|go (?:test|vet|build))\b/g,
    sample: 'Verify with npx vitest run.',
  },
  {
    kind: 'suppression or skip, as one language spells it',
    pattern: new RegExp(
      [
        '\\.(?:only|skip)\\b',
        '\\b(?:xit|fit|xdescribe|fdescribe)\\(',
        '\\bas any\\b',
        `${tsPrefix}-[a-z-]+`,
        `${eslint}-[a-z-]+`,
        `${biome}-[a-z]+`,
        '(?:istanbul|v8|c8)\\s+ignore',
        '#\\s*type:\\s*ignore',
        '\\bnoqa\\b',
        '//\\s*nolint',
        '\\bt\\.Skip\\b',
        '#\\[ignore\\]',
        'pragma: no cover',
        'catch\\s*\\{\\s*\\}',
        'except:\\s*pass',
      ].join('|'),
      'g',
    ),
    sample: 'Never use as any to get past the type checker.',
  },
  {
    kind: 'path of the host',
    pattern: /(?<![\w./-])(?:src|tests?|lib|app|pkg|cmd|internal)\/[\w.*-]*/g,
    sample: 'Put it in src/foo.ts.',
  },
  {
    kind: 'file of one language',
    pattern: /(?<![\w-])[\w-]+\.(?:ts|tsx|js|jsx|go|py|rs|java|kt|rb|php|cs|swift)\b/g,
    sample: 'Edit foo.ts and its test.',
  },
  {
    kind: 'manifest or config of one ecosystem',
    pattern: /\b(?:package(?:-lock)?\.json|tsconfig[\w.-]*|go\.(?:mod|sum)|Cargo\.(?:toml|lock)|pyproject\.toml|requirements\.txt|pom\.xml|build\.gradle|Gemfile|composer\.json)\b/g,
    sample: 'Read package.json first.',
  },
  {
    kind: 'rule or idiom of one codebase',
    pattern: /\b(?:money|cents|pure functions?|plain data)\b/gi,
    sample: 'Money is integer cents.',
  },
];

/** Every word in `text` that states a fact about a host, as `file:line: word (kind)`. */
export function hostFacts(file, text) {
  return text.split('\n').flatMap((line, index) =>
    KINDS.flatMap(({ kind, pattern }) => [...line.matchAll(pattern)].map(([word]) => `${file}:${index + 1}: ${word.trim()} (${kind})`)),
  );
}
