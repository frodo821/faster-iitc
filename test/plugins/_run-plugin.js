import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { transformSync } from 'esbuild';
import sinon from 'sinon';

/* global IITC */

/**
 * Runs the code of a plugin as the wrapper of the build does: in a function of its own, so the names it declares at
 * the top (setup, its highlighters) stay inside. TypeScript is compiled as tools/compile-ts.mjs does; the JavaScript
 * goes through the same transform. Every call runs the code again, with a fresh namespace on window.plugin.
 *
 * @param {string} name - file name in plugins/, without extension (`.ts` is taken when there is one)
 * @returns {{ setup: Function | undefined, changelog: Array | undefined }}
 */
export function runPlugin(name) {
  // as the wrapper does, the namespace of plugins is there before any plugin runs
  window.plugin = window.plugin || {};
  const base = fileURLToPath(new URL(`../../plugins/${name}`, import.meta.url));
  const file = [`${base}.ts`, `${base}.js`].find((candidate) => existsSync(candidate));
  const { code } = transformSync(readFileSync(file, 'utf8'), {
    loader: 'ts',
    target: 'es2022',
    tsconfigRaw: { compilerOptions: { useDefineForClassFields: true, verbatimModuleSyntax: false } },
  });
  return new Function(
    `${code}\nreturn { setup: typeof setup === 'function' ? setup : undefined, changelog: typeof changelog === 'undefined' ? undefined : changelog };`
  )();
}

/**
 * Runs `setup` of a highlighter plugin, and returns the highlight functions it adds, by name.
 *
 * @param {Function} setup
 * @returns {Object<string, Function>}
 */
export function highlightersOf(setup) {
  const added = {};
  const portal = IITC.portal;
  IITC.portal = { ...portal, highlighter: { add: (name, callback) => (added[name] = callback) } };
  try {
    setup();
  } finally {
    IITC.portal = portal;
  }
  return added;
}

/**
 * A portal marker as highlighters see it, with `setStyle` a spy.
 *
 * @param {object} options - the options of the marker: team, level, guid, timestamp, data
 */
export function fakePortal(options) {
  return { options: { team: window.TEAM_RES, level: 0, data: {}, ...options }, setStyle: sinon.spy() };
}
