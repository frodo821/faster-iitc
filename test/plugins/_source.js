import { readFile } from 'node:fs/promises';
import { transform } from 'esbuild';

/**
 * The code of a plugin as the build runs it, from plugins/<name>.ts or plugins/<name>.js: types removed, nothing
 * else changed. Specs evaluate it to reach what a plugin keeps to itself, such as `setup`.
 *
 * @param {string} name - File name of the plugin, without extension
 * @returns {Promise<string>} The code
 */
export async function pluginSource(name) {
  const read = (ext) => readFile(new URL(`../../plugins/${name}.${ext}`, import.meta.url), 'utf8');
  try {
    const { code } = await transform(await read('ts'), { loader: 'ts', target: 'es2022' });
    return code;
  } catch (e) {
    if (e.code !== 'ENOENT') throw e;
    return read('js');
  }
}

/**
 * Runs a fresh copy of a plugin, which replaces its namespace on window.plugin, and gives its setup
 *
 * @param {string} name - File name of the plugin, without extension
 * @returns {Promise<Function>} The setup of the copy
 */
export async function freshPlugin(name) {
  return new Function(`${await pluginSource(name)}\nreturn setup;`)();
}
