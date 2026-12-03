#!/usr/bin/env node
/**
 * Checks this fork against upstream (IITC-CE), at the upstream commit it last merged:
 *
 * 1. the boundary specs (test/boundary) run on upstream's own code, with IITC_BOUNDARY_BASELINE=upstream, so that
 *    they still describe upstream and the deviations of test/boundary/deviations.js are the only differences;
 * 2. upstream's plugins, built by upstream, are loaded on this fork's build, and what they see and leave there is
 *    compared with test/bundle/surface-plugins.json, as with this fork's own plugins (tools/boot-surface.mjs).
 *    Upstream's plugins stand in for the plugins of third parties, which are written against upstream.
 *
 * The upstream commit is the merge base of HEAD and the upstream branch: origin/master unless given with
 * --upstream <ref> (or IITC_UPSTREAM_REF). Upstream is taken out of git into build/upstream, built with this
 * checkout's node_modules, and this fork is built into build/local.
 *
 * Usage: node tools/upstream-compat.mjs [--upstream <ref>]
 */
import { join } from 'node:path';
import { buildBoth, root, run, upstreamRef, upstreamTree } from './upstream-tree.mjs';

const dir = upstreamTree(upstreamRef(process.argv.slice(2)));

const mocha = join(root, 'node_modules', 'mocha', 'bin', 'mocha.js');
const results = {
  'boundary specs on upstream': run(
    'boundary specs on upstream',
    process.execPath,
    [mocha, '--node-option', 'import=tsx', '-r', 'test/_mocks.js', '--exit', 'test/boundary/*.spec.js'],
    { cwd: dir, env: { ...process.env, IITC_BOUNDARY_BASELINE: 'upstream' } }
  ),
};

results["upstream's plugins on this build"] =
  buildBoth(dir) &&
  run("upstream's plugins on this build", process.execPath, [
    join(root, 'tools', 'boot-surface.mjs'),
    join(root, 'build', 'local', 'total-conversion-build.user.js'),
    '--plugins',
    join(dir, 'build', 'local', 'plugins'),
  ]);

console.log('');
for (const [title, ok] of Object.entries(results)) console.log(`${ok ? 'ok  ' : 'FAIL'} ${title}`);
process.exit(Object.values(results).every(Boolean) ? 0 : 1);
