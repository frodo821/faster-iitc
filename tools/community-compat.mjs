#!/usr/bin/env node
/**
 * Loads the community plugins of test/community/plugins.txt on upstream's build and on this fork's build, and
 * compares what they do on each: what they add to window, IITC, L, window.plugin, the map panes and layers, the
 * hooks they register, and the errors they cause. Each build boots with its own bundled plugins, as an agent uses it,
 * once without and once with the community plugins; what the community plugins change must be the same on both.
 *
 * The plugins come from https://github.com/IITC-CE/Community-plugins at the commit the list names, fetched into
 * build/community. They are run in jsdom only, as the bundled ones are by tools/boot-surface.mjs; their requests stay
 * pending. They set themselves up: what they do on map data, or when their buttons are pressed, is not covered.
 *
 * Usage: node tools/community-compat.mjs [--upstream <ref>] [--each]
 *   --each  also loads each plugin alone on both builds, to tell which plugins the differences come from
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildBoth, root, upstreamRef, upstreamTree } from './upstream-tree.mjs';

const args = process.argv.slice(2);
const listFile = join(root, 'test', 'community', 'plugins.txt');
const list = readFileSync(listFile, 'utf8');
const commit = list.match(/^# commit ([0-9a-f]{40})$/m)[1];
const paths = list
  .split('\n')
  .map((line) => line.replace(/(^|\s)#.*$/, '').trim())
  .filter(Boolean);

// the community repository at the commit of the list
const community = join(root, 'build', 'community');
const sh = (command) => execFileSync('sh', ['-c', command], { cwd: community, stdio: ['ignore', 'pipe', 'inherit'], encoding: 'utf8' }).trim();
if (!existsSync(join(community, '.git')) || sh('git rev-parse HEAD') !== commit) {
  rmSync(community, { recursive: true, force: true });
  mkdirSync(community, { recursive: true });
  sh(`git init -q && git fetch -q --depth 1 https://github.com/IITC-CE/Community-plugins.git ${commit} && git checkout -q FETCH_HEAD`);
}
console.log(`community plugins: ${paths.length}, at ${commit.slice(0, 7)}`);

const upstream = upstreamTree(upstreamRef(args));
if (!buildBoth(upstream)) process.exit(1);
const builds = { upstream: join(upstream, 'build', 'local'), fork: join(root, 'build', 'local') };

const out = join(root, 'build', 'community-compat');
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

/** Boots a build with its bundled plugins, then the given community plugins; gives the surface found. */
function surface(build, name, plugins) {
  const listed = join(out, `${name}.txt`);
  writeFileSync(listed, plugins.map((path) => join(community, path)).join('\n') + '\n');
  const file = join(out, `${name}.json`);
  const bootArgs = [join(root, 'tools', 'boot-surface.mjs'), join(builds[build], 'total-conversion-build.user.js')];
  bootArgs.push('--plugins', join(builds[build], 'plugins'), '--plugins', listed, '--out', file);
  const result = spawnSync(process.execPath, bootArgs, { encoding: 'utf8' });
  if (result.status !== 0) throw new Error(`${name}: ${result.stderr || result.stdout}`);
  return JSON.parse(readFileSync(file, 'utf8'));
}

const PARTS = ['window', 'IITC', 'L', 'panes', 'layers', 'plugin', 'highlighters', 'layerChooser', 'toolbox'];

/** What the community plugins changed: the entries they added and removed, the hooks and the errors. */
function delta(before, after) {
  const result = { booted: after.booted };
  for (const part of PARTS) {
    const was = new Set(before[part]);
    const is = new Set(after[part]);
    result[part] = [...[...is].filter((key) => !was.has(key)).map((key) => `+${key}`), ...[...was].filter((key) => !is.has(key)).map((key) => `-${key}`)];
  }
  result.hooks = {};
  for (const name of new Set([...Object.keys(before.hooks), ...Object.keys(after.hooks)])) {
    const added = (after.hooks[name] ?? 0) - (before.hooks[name] ?? 0);
    if (added) result.hooks[name] = added;
  }
  const known = [...before.errors];
  result.errors = after.errors.filter((error) => {
    const at = known.indexOf(error);
    if (at < 0) return true;
    known.splice(at, 1);
    return false;
  });
  return result;
}

/** How the change on this fork differs from the change on upstream. */
function differences(onUpstream, onFork) {
  const problems = [];
  if (onUpstream.booted !== onFork.booted) problems.push(`booted: ${onUpstream.booted} on upstream, ${onFork.booted} here`);
  for (const part of [...PARTS, 'errors']) {
    const up = new Set(onUpstream[part]);
    const here = new Set(onFork[part]);
    for (const key of up) if (!here.has(key)) problems.push(`${part}: only on upstream: ${key}`);
    for (const key of here) if (!up.has(key)) problems.push(`${part}: only here: ${key}`);
  }
  for (const name of new Set([...Object.keys(onUpstream.hooks), ...Object.keys(onFork.hooks)])) {
    if (onUpstream.hooks[name] !== onFork.hooks[name]) {
      problems.push(`hooks: ${name}: ${onUpstream.hooks[name] ?? 0} handlers added on upstream, ${onFork.hooks[name] ?? 0} here`);
    }
  }
  return problems;
}

function compare(name, plugins) {
  const [onUpstream, onFork] = ['upstream', 'fork'].map((build) =>
    delta(surface(build, `${name}-${build}-base`, []), surface(build, `${name}-${build}`, plugins))
  );
  return { onUpstream, onFork, problems: differences(onUpstream, onFork) };
}

const all = compare('all', paths);
console.log(
  `\nthe community plugins add on upstream: ${all.onUpstream.plugin.length} window.plugin entries, ` +
    `${Object.values(all.onUpstream.hooks).reduce((sum, n) => sum + n, 0)} hook handlers, ${all.onUpstream.errors.length} errors`
);
for (const error of all.onUpstream.errors) console.log(`  error on both: ${error}`);
if (all.problems.length) console.log(`\n${all.problems.length} differences from upstream:\n${all.problems.join('\n')}`);

if (args.includes('--each')) {
  console.log('\neach plugin alone:');
  for (const path of paths) {
    const { problems } = compare('each', [path]);
    console.log(`${problems.length ? 'DIFF' : 'ok  '} ${path}`);
    for (const problem of problems) console.log(`     ${problem}`);
  }
}

console.log(
  all.problems.length
    ? '\nFAIL: the community plugins do not do on this build what they do on upstream'
    : '\nok: the community plugins do on this build what they do on upstream'
);
process.exit(all.problems.length ? 1 : 0);
