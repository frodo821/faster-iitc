/**
 * Upstream's tree, at the upstream commit this fork last merged, for the checks of tools/upstream-compat.mjs and
 * tools/community-compat.mjs.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, rmSync, symlinkSync } from 'node:fs';
import { join, resolve } from 'node:path';

export const root = resolve(new URL('..', import.meta.url).pathname);

export const git = (...gitArgs) => execFileSync('git', gitArgs, { cwd: root, encoding: 'utf8' }).trim();

/** Runs a command with its output shown; tells whether it succeeded. */
export const run = (title, command, commandArgs, options = {}) => {
  console.log(`\n== ${title}`);
  return spawnSync(command, commandArgs, { stdio: 'inherit', ...options }).status === 0;
};

/** The upstream branch given with --upstream <ref>, IITC_UPSTREAM_REF, or origin/master. */
export const upstreamRef = (args) => {
  const at = args.indexOf('--upstream');
  return at >= 0 ? args[at + 1] : process.env.IITC_UPSTREAM_REF || 'origin/master';
};

/**
 * Takes upstream's tree at the merge base of HEAD and the upstream branch out of git into build/upstream, with the
 * boundary specs and mocks of this fork and its node_modules
 *
 * @param {string} ref - The upstream branch
 * @returns {string} The directory
 */
export function upstreamTree(ref) {
  const base = git('merge-base', 'HEAD', ref);
  console.log(`upstream: ${git('log', '-1', '--format=%h %s', base)} (merge base of HEAD and ${ref})`);
  const dir = join(root, 'build', 'upstream');
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  execFileSync('sh', ['-c', `git archive ${base} | tar -x -C "${dir}"`], { cwd: root, stdio: 'inherit' });
  rmSync(join(dir, 'test'), { recursive: true, force: true });
  cpSync(join(root, 'test', 'boundary'), join(dir, 'test', 'boundary'), { recursive: true });
  cpSync(join(root, 'test', '_mocks.js'), join(dir, 'test', '_mocks.js'));
  symlinkSync(join(root, 'node_modules'), join(dir, 'node_modules'), 'dir');
  return dir;
}

/** Builds upstream's tree and this fork, each into its build/local. */
export const buildBoth = (dir) =>
  run('upstream build', join(dir, 'build.py'), ['local'], { cwd: dir }) && run('this build', join(root, 'build.py'), ['local'], { cwd: root });
