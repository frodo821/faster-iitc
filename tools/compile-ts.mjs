#!/usr/bin/env node
/**
 * Compiles TypeScript from stdin to JavaScript on stdout: types are removed, nothing else is done (no bundling, no
 * renaming), as tools/build-core.mjs does for core. build_plugin.py runs it on the code of a plugin written in
 * TypeScript, below its metablock.
 *
 * Usage: node tools/compile-ts.mjs <name for messages>  < source.ts  > source.js
 */
import { transform } from 'esbuild';

const name = process.argv[2] || 'stdin.ts';
const chunks = [];
for await (const chunk of process.stdin) chunks.push(chunk);
const source = Buffer.concat(chunks).toString('utf8');

let { code, warnings } = await transform(source, {
  loader: 'ts',
  sourcefile: name,
  target: 'es2022',
  charset: 'utf8',
  legalComments: 'inline',
  tsconfigRaw: { compilerOptions: { useDefineForClassFields: true, verbatimModuleSyntax: false } },
});
for (const warning of warnings) process.stderr.write(`${name}: ${warning.text}\n`);
// build_plugin.py fills in its templates ('@include_string:...@' and the like) only in single quotes
code = code.replace(/"(@\w+(?::[\w./-]+)?@)"/g, "'$1'");
const statement = code.match(/^\s*(import|export)\b.*$/m);
if (statement) {
  process.stderr.write(`${name}: a plugin is one script, and may import only types; found: ${statement[0].trim()}\n`);
  process.exit(1);
}
process.stdout.write(code);
