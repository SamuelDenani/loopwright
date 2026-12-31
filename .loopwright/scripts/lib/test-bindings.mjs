/**
 * Whether a name such as `it` or `fit` is the runner's or the project's own.
 * The compiler resolves it, so a loop variable called `it` hides only the calls
 * inside its own scope.
 */
import ts from 'typescript';

/** Modules whose `it`, `test` and `fit` are the real thing. */
const RUNNERS = new Set([
  'vitest', 'bun:test', 'node:test', 'mocha', 'jasmine', 'ava', 'test', '@jest/globals', '@playwright/test',
  'playwright/test', '@effect/vitest', '@fast-check/vitest', '@std/testing/bdd', 'jsr:@std/testing/bdd', 'vite-plus/test',
]);
/** Globals that a variable can take a real test function from. */
const RUNNER_GLOBALS = new Set([
  'it', 'test', 'xit', 'xtest', 'fit', 'describe', 'xdescribe', 'fdescribe', 'suite', 'globalThis', 'jasmine',
]);
const REQUIRED = /^(?:await\s+)?(?:require|import)\(\s*['"]([^'"]+)['"]/;
/** What gives a name a value here. A `.js` file also "declares" `fit.retries = 2`. */
const DECLARATIONS = [
  ts.isVariableDeclaration, ts.isBindingElement, ts.isParameter, ts.isFunctionDeclaration, ts.isFunctionExpression,
  ts.isClassDeclaration, ts.isImportClause, ts.isImportSpecifier, ts.isNamespaceImport, ts.isImportEqualsDeclaration,
];

const checkers = new WeakMap();

/** A type checker that sees this file and nothing else. */
function checkerFor(sourceFile) {
  if (!checkers.has(sourceFile)) {
    const options = { noLib: true, noResolve: true, allowJs: true, allowNonTsExtensions: true, types: [] };
    const host = {
      ...ts.createCompilerHost(options),
      getSourceFile: (name) => (name === sourceFile.fileName ? sourceFile : undefined),
    };
    checkers.set(sourceFile, ts.createProgram([sourceFile.fileName], options, host).getTypeChecker());
  }
  return checkers.get(sourceFile);
}

/** `node` and everything around it, up to the file. */
function* upwards(node) {
  for (let current = node; current && !ts.isSourceFile(current); current = current.parent) yield current;
}

/** The module a declaration takes its value from, when it is an import or a require. */
function moduleOf(declaration) {
  for (const node of upwards(declaration)) {
    if (ts.isImportDeclaration(node)) return node.moduleSpecifier.text;
    if (ts.isImportEqualsDeclaration(node)) return node.moduleReference.expression?.text;
    if (ts.isVariableDeclaration(node)) return REQUIRED.exec(node.initializer?.getText() ?? '')?.[1];
  }
  return undefined;
}

/** The name a variable's value starts from: `it` in `const fit = it.only`. */
function sourceOf(declaration) {
  let node = [...upwards(declaration)].find(ts.isVariableDeclaration)?.initializer;
  while (node?.expression) node = node.expression;
  return node && ts.isIdentifier(node) ? node : undefined;
}

/** The declaration that gives this file its own value for the name, if any. */
function localDeclaration(identifier, sourceFile) {
  const declaration = checkerFor(sourceFile).getSymbolAtLocation(identifier)?.declarations?.[0];
  if (!declaration || !DECLARATIONS.some((matches) => matches(declaration))) return undefined;
  // `declare` may sit on a `declare global` block around it, and a type-only import brings no value.
  const ambient = [...upwards(declaration)].some((node) => ts.getCombinedModifierFlags(node) & ts.ModifierFlags.Ambient);
  return ambient || ts.isTypeOnlyImportOrExportDeclaration(declaration) ? undefined : declaration;
}

/** True when the value comes from a runner, directly or through another variable. */
function isFromRunner(declaration, sourceFile, seen) {
  if (RUNNERS.has(moduleOf(declaration))) return true;
  const source = sourceOf(declaration);
  if (!source || seen.has(source.text)) return false;
  const next = localDeclaration(source, sourceFile);
  return next ? isFromRunner(next, sourceFile, seen.add(source.text)) : RUNNER_GLOBALS.has(source.text);
}

/**
 * True when the file declares the name itself, or imports it from something
 * that is not a runner. A global, or a `declare` for one, is not the file's.
 */
export function isOwnName(identifier, sourceFile) {
  const declaration = localDeclaration(identifier, sourceFile);
  return declaration !== undefined && !isFromRunner(declaration, sourceFile, new Set());
}
