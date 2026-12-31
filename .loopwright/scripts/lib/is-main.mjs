/**
 * True when the module at `metaUrl` is the script node was started with.
 * Node resolves symlinks in import.meta.url but leaves argv[1] as it was given
 * (macOS /tmp and /var are symlinks), so argv[1] is resolved the same way.
 */
import { realpathSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export function isMain(metaUrl) {
  try {
    return metaUrl === pathToFileURL(realpathSync(process.argv[1])).href;
  } catch {
    return false; // no argv[1] (node -e), or not a file
  }
}
