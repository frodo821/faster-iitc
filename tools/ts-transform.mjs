/**
 * TypeScript to JavaScript for the build, shared by tools/build-core.mjs and tools/compile-ts.mjs: types are removed,
 * nothing else is done (no bundling, no renaming), and the build templates of build_plugin.py ('@include_raw:...@',
 * '@build_date@' and the like) come out as written.
 */
import { transform } from 'esbuild';

const TEMPLATE = /'(@\w+(?::[\w./-]+)?@)'/g;

/**
 * @param {string} source - TypeScript
 * @param {string} name - the file, for messages
 * @returns {Promise<{code: string, warnings: string[]}>}
 */
export async function compileTs(source, name) {
  // esbuild joins adjacent strings ('...Built: ' + '@build_date@'), and writes them in double quotes, where the build
  // no longer finds a template; as identifiers, they stay apart and are put back after
  const templates = [];
  const hidden = source.replace(TEMPLATE, (_, template) => `__IITC_TEMPLATE_${templates.push(template) - 1}__`);
  const { code, warnings } = await transform(hidden, {
    loader: 'ts',
    sourcefile: name,
    target: 'es2022',
    charset: 'utf8',
    legalComments: 'inline',
    tsconfigRaw: { compilerOptions: { useDefineForClassFields: true, verbatimModuleSyntax: false } },
  });
  const restored = code.replace(/__IITC_TEMPLATE_(\d+)__/g, (_, i) => `'${templates[+i]}'`);
  return { code: restored, warnings: warnings.map((w) => w.text) };
}
