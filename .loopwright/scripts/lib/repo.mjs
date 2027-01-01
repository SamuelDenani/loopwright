// `owner/name` of a git remote (https, ssh or scp form), or null. Asks git only, never the network.
export function parseRepo(url) {
  const parts = url.trim().replace(/\/+$/, '').replace(/\.git$/, '').split(/[/:]/).slice(-2);
  return parts.length === 2 && parts.every((part) => /^[\w.-]+$/.test(part)) ? parts.join('/') : null;
}

// `exec(file, args)` gives `{status, stdout}`. A pre-push hook gets a URL in place of a remote name.
export function repoOf(exec, remote) {
  const result = exec('git', ['remote', 'get-url', remote]);
  if (result.status === 0) return parseRepo(result.stdout);
  return remote.includes(':') ? parseRepo(remote) : null;
}
