#!/usr/bin/env node
/**
 * Bundles the modules of core/code into one script for the userscript, with esbuild. build_plugin.py puts the
 * result where `'@bundle_code@'` stands in core/total-conversion-build.js.
 *
 * The modules run in the order they always did: the polyfills first, then by file name. Each one gets its own
 * `log` (a ulog logger named after the file), as the wrapping of the former build gave it. The code is not
 * minified, and keeps its names: plugins read core functions, and some patch them through their source.
 *
 * Usage: node tools/build-core.mjs <core dir>  (writes the bundle to stdout)
 */
import { build } from 'esbuild';
import { readdirSync, readFileSync } from 'node:fs';
import { basename, extname, join, resolve } from 'node:path';

const coreDir = resolve(process.argv[2] || 'core');
const codeDir = join(coreDir, 'code');

const SOURCE = /\.(js|ts)$/;
const isModule = (name) => SOURCE.test(name) && !name.endsWith('.d.ts');
// polyfills go first: other files may call what they provide while loading
const files = readdirSync(codeDir)
  .filter(isModule)
  .sort((a, b) => (a.startsWith('utils_polyfills.') ? -1 : b.startsWith('utils_polyfills.') ? 1 : a < b ? -1 : a > b ? 1 : 0));

const entry = files.map((file) => `import './code/${file}';`).join('\n');

// gives each module of core/code a `log` of its own, as `var log = ulog('<name>')` did
const moduleLog = {
  name: 'iitc-module-log',
  setup(b) {
    b.onLoad({ filter: /[\\/]core[\\/]code[\\/][^\\/]+\.(js|ts)$/ }, (args) => {
      const ext = extname(args.path);
      const stem = basename(args.path, ext);
      const source = readFileSync(args.path, 'utf8');
      return {
        contents: `const log = ulog(${JSON.stringify(stem)});\n${source}`,
        loader: ext === '.ts' ? 'ts' : 'js',
      };
    });
  },
};

const result = await build({
  stdin: { contents: entry, resolveDir: coreDir, sourcefile: 'core-entry.js', loader: 'js' },
  bundle: true,
  write: false,
  format: 'iife',
  platform: 'browser',
  target: 'es2022',
  minify: false,
  keepNames: false,
  treeShaking: false,
  legalComments: 'inline',
  charset: 'utf8',
  logLevel: 'warning',
  plugins: [moduleLog],
});

// the build templates of build_plugin.py ('@include_raw:...@' and the like) are matched in single quotes
const code = result.outputFiles[0].text.replace(/"(@\w+(?::[\w./-]+)?@)"/g, "'$1'");
process.stdout.write(code);
