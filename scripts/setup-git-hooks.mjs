#!/usr/bin/env node
/**
 * Enable repo git hooks for SSH commit signing (passphrase prompt on commit).
 * Run once per clone: npm run setup:hooks
 */
import { chmodSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const hooksDir = join(root, '.githooks');
const hooks = ['pre-commit', 'post-commit', 'pre-push'];

for (const hook of hooks) {
  const path = join(hooksDir, hook);
  if (!existsSync(path)) {
    console.error(`Missing hook: ${path}`);
    process.exit(1);
  }
  chmodSync(path, 0o755);
}

const git = (args) =>
  execFileSync('git', args, { cwd: root, stdio: 'inherit' });

git(['config', 'core.hooksPath', '.githooks']);
git(['config', 'commit.gpgsign', 'true']);
git(['config', 'user.name', 'abhishek.rdx']);
git(['config', 'user.email', '48567820+codeforstartups@users.noreply.github.com']);
git(['config', 'user.signingkey', `${process.env.HOME}/.ssh/id_ed25519.pub`]);
git(['config', 'gpg.format', 'ssh']);

console.log('\nGit hooks enabled for pinpole-mcp.');
console.log('Repo-local signing identity set (global gitconfig unchanged).');
console.log('');
console.log('Workflow:');
console.log('  1. Commit in GitHub Desktop (or terminal) — enter SSH passphrase when asked');
console.log('  2. Push from GitHub Desktop');
console.log('');
console.log('If push fails with "verified signatures", run once on codeforstartups GitHub:');
console.log('  Settings → SSH keys → New SSH key → Key type: Signing key');
console.log('  Paste: cat ~/.ssh/id_ed25519.pub');
console.log('');
