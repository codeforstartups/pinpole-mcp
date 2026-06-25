#!/usr/bin/env node
/**
 * Re-sign every commit ahead of origin/main with the verified codeforstartups identity.
 * Run after: ssh-add ~/.ssh/id_ed25519
 */
import { execFileSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const NAME = 'abhishek.rdx';
const EMAIL = '48567820+codeforstartups@users.noreply.github.com';

const git = (args, inherit = true) =>
  execFileSync('git', args, {
    cwd: root,
    stdio: inherit ? 'inherit' : 'pipe',
    encoding: inherit ? undefined : 'utf8',
  });

const ahead = git(
  ['rev-list', '--count', 'origin/main..HEAD'],
  false,
).trim();

if (ahead === '0') {
  console.log('Nothing to re-sign — branch matches origin/main.');
  process.exit(0);
}

console.log(`Re-signing ${ahead} commit(s) ahead of origin/main...\n`);

const execCmd = [
  '-c',
  `user.name=${NAME}`,
  '-c',
  `user.email=${EMAIL}`,
  'commit',
  '--amend',
  '--no-edit',
  '--reset-author',
  '-n',
  '-S',
].join(' ');

git([
  '-c',
  `user.name=${NAME}`,
  '-c',
  `user.email=${EMAIL}`,
  'rebase',
  'origin/main',
  '--exec',
  `git -c user.name=${NAME} -c user.email=${EMAIL} commit --amend --no-edit --reset-author -n -S`,
]);

console.log('\nDone. Push from GitHub Desktop.');
