#!/usr/bin/env node
/**
 * Builds the modules of core/code into one script for the userscript. build_plugin.py puts the result where
 * `'@bundle_code@'` stands in core/total-conversion-build.js.
 *
 * Each module is compiled on its own by esbuild (TypeScript to JavaScript, nothing else), and wrapped in a function
 * of its own with a `log` named after its file, as the former build did. Nothing is bundled: a bundler renames
 * names that clash between modules (`log` to `log5`, say), and plugins read the source of core functions, some to
 * patch them through toString() and eval, where the names must stay as written. So modules share nothing but the
 * globals (`IITC`, `window`); an `import` between them may only bring types.
 * (tsconfig.json has every file be a module, so that TypeScript keeps the names of each to itself.)
 *
 * The modules run in the order they always did: the polyfills first, then by file name.
 *
 * Usage: node tools/build-core.mjs <core dir>  (writes the script to stdout)
 */
import { transform } from 'esbuild';
import { readdirSync, readFileSync } from 'node:fs';
import { basename, extname, join, resolve } from 'node:path';

const coreDir = resolve(process.argv[2] || 'core');
const codeDir = join(coreDir, 'code');

const isModule = (name) => /\.(js|ts)$/.test(name) && !name.endsWith('.d.ts');
const order = (a, b) => (a.startsWith('utils_polyfills.') ? -1 : b.startsWith('utils_polyfills.') ? 1 : a < b ? -1 : a > b ? 1 : 0);
const files = readdirSync(codeDir).filter(isModule).sort(order);

const stems = files.map((file) => basename(file, extname(file)));
const twice = stems.filter((stem, i) => stems.indexOf(stem) !== i);
if (twice.length) throw new Error(`core/code has both a .js and a .ts module of: ${twice.join(', ')}`);

const compile = async (file) => {
  const ext = extname(file);
  const source = readFileSync(join(codeDir, file), 'utf8');
  if (ext === '.js') return source;
  let { code, warnings } = await transform(source, {
    loader: 'ts',
    sourcefile: `core/code/${file}`,
    target: 'es2022',
    charset: 'utf8',
    legalComments: 'inline',
    tsconfigRaw: { compilerOptions: { useDefineForClassFields: true, verbatimModuleSyntax: false } },
  });
  for (const warning of warnings) process.stderr.write(`core/code/${file}: ${warning.text}\n`);
  // build_plugin.py fills in its templates ('@include_string:...@' and the like) only in single quotes
  code = code.replace(/"(@\w+(?::[\w./-]+)?@)"/g, "'$1'");
  const statement = code.match(/^\s*(import|export)\b.*$/m);
  if (statement) throw new Error(`core/code/${file}: modules share only globals, and import only types; found: ${statement[0].trim()}`);
  return code;
};

const wrap = (file, content) => `
// *** module: ${file} ***
(function () {
var log = ulog('${basename(file, extname(file))}');
${content}

})();
`;

const parts = await Promise.all(files.map(async (file) => wrap(file, await compile(file))));
process.stdout.write(parts.join('\n'));
