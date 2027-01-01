// A `git` that answers the few questions about remotes that the code asks, from tables, and never runs a process.
const done = (stdout = '', status = 0) => ({ status, stdout, stderr: '' });

// `remotes` maps a name to its URL; `config` maps `remote.<name>.gh-resolved` to its value.
export function gitExec({ remotes = { origin: 'https://github.com/o/r.git' }, config = {} } = {}) {
  return (file, args) => {
    const line = args.join(' ');
    if (line === 'remote') return done(Object.keys(remotes).map((name) => `${name}\n`).join(''));
    if (args[0] === 'remote' && args[1] === 'get-url') return args[2] in remotes ? done(`${remotes[args[2]]}\n`) : done('', 128);
    if (args[0] === 'config' && args.includes('--get-regexp')) {
      const lines = Object.entries(config).map(([key, value]) => `${key} ${value}\n`);
      return done(lines.join(''), lines.length ? 0 : 1);
    }
    throw new Error(`unexpected ${file} call: ${line}`);
  };
}
