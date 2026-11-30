// Resolve an existing repository checkout in container and sibling workspaces.
// Callers retain their explicit path overrides and decide what to do when absent.
import path from 'node:path';
import { existsSync } from 'node:fs';

function workspaceStart(from) {
  const start = path.resolve(from);
  let directory = start;
  for (let depth = 0; depth < 12; depth++) {
    if (existsSync(path.join(directory, '.git'))) {
      const parent = path.dirname(directory), container = path.dirname(parent);
      if (path.basename(parent) === 'worktrees' && !existsSync(path.join(parent, '.git'))
          && !existsSync(path.join(container, '.git')))
        return path.dirname(container);
      if (path.basename(directory) === 'main' && !existsSync(path.join(parent, '.git')))
        return container;
      return parent;
    }
    const parent = path.dirname(directory);
    if (parent === directory) break;
    directory = parent;
  }
  return start;
}

export function repositoryCandidates(from, repository) {
  if (!/^[A-Za-z0-9_.-]+(?:\/[A-Za-z0-9_.-]+)?$/.test(repository)
      || repository.split('/').some(part => part === '.' || part === '..'))
    throw new TypeError('Expected a repository name or owner/name.');
  const leaf = repository.split('/').at(-1), found = new Set();
  let directory = workspaceStart(from);
  for (let depth = 0; depth < 12; depth++) {
    if (repository.includes('/')) found.add(path.join(directory, repository));
    found.add(path.join(directory, leaf, 'main'));
    found.add(path.join(directory, leaf + '-main'));
    found.add(path.join(directory, leaf));
    const parent = path.dirname(directory);
    if (parent === directory) break;
    directory = parent;
  }
  return [...found];
}

export function findRepositoryCheckout(from, repository) {
  const candidates = repositoryCandidates(from, repository), leaf = repository.split('/').at(-1);
  return candidates.find(candidate => existsSync(path.join(candidate, '.git'))
    && !(path.basename(candidate) === 'main' && path.basename(path.dirname(candidate)) === leaf
      && existsSync(path.join(path.dirname(candidate), '.git')))) || null;
}
