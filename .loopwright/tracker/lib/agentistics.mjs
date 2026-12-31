import { accessSync, statSync, constants } from 'node:fs';
import { delimiter, join } from 'node:path';

const test = (path, kind) => {
  try {
    if (kind === 'file') accessSync(path, constants.X_OK);
    return kind === 'file' ? statSync(path).isFile() : statSync(path).isDirectory();
  } catch {
    return false;
  }
};

// Looks at the disk and runs nothing: both the command and the data folder must be there.
export function findAgentistics({ home, env }, { systemBins = ['/usr/local/bin'] } = {}) {
  const bins = [...(env.PATH ?? '').split(delimiter).filter(Boolean), join(home, '.local', 'bin'), ...systemBins];
  const data = env.AGENTISTICS_DIR || join(home, '.agentistics');
  return bins.some((dir) => test(join(dir, 'agentop'), 'file')) && test(data, 'dir');
}
