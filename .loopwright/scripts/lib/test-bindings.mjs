/**
 * Whether a name such as `it` or `fit` is the runner's or the project's own.
 * The compiler resolves it, so a loop variable called `it` hides only the calls
 * inside its own scope.
 */
import ts from 'typescript';

/** Modules whose `it`, `test` and `fit` are the real thing. */
const RUNNERS = new Set(['vitest', 'bun:test', 'node:test', '@jest/globals', '@playwright/test', 'mocha']);
const REQUIRED = /^(?:await\s+)?(?:require|import)\(\s*['"]([^'"]+)['"]/;

const checkers = new WeakMap();

/** A type checker that sees this file and nothing else. */
function checkerFor(sourceFile) {
  if (!checkers.has(sourceFile)) {
    const options = { noLib: true, noResolve: true, allowJs: true, allowNonTsExtensions: true };
    const host = {
      ...ts.createCompilerHost(options),
      getSourceFile: (name) => (name === sourceFile.fileName ? sourceFile : undefined),
    };
    checkers.set(sourceFile, ts.createProgram([sourceFile.fileName], options, host).getTypeChecker());
  }
  return checkers.get(sourceFile);
}

/** The module a declaration takes its value from, when it is an import or a require. */
function moduleOf(declaration) {
  for (let node = declaration; node && !ts.isSourceFile(node); node = node.parent) {
    if (ts.isImportDeclaration(node)) return node.moduleSpecifier.text;
    if (ts.isVariableDeclaration(node)) return REQUIRED.exec(node.initializer?.getText() ?? '')?.[1];
  }
  return undefined;
}

/**
 * True when the file declares the name itself, or imports it from something
 * that is not a runner. A global, or a `declare` for one, is not the file's.
 */
export function isOwnName(identifier, sourceFile) {
  const declaration = checkerFor(sourceFile).getSymbolAtLocation(identifier)?.declarations?.[0];
  if (!declaration || ts.getCombinedModifierFlags(declaration) & ts.ModifierFlags.Ambient) return false;
  return !RUNNERS.has(moduleOf(declaration));
}
