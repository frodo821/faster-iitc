#!/usr/bin/env node
/**
 * Boots a built IITC userscript in a jsdom page that stands in for the Intel map, and checks what plugins can
 * see of it: the properties of window, the IITC namespaces two levels deep, Leaflet, the map panes and layers,
 * and the hooks registered; of each function, its kind (function, class, async, arrow), arity and the
 * enumerable keys of its prototype. The result is compared with test/bundle/surface.json, first recorded from the
 * build before the TypeScript rewrite, so that the rewrite keeps the surface plugins rely on; it is recorded anew
 * only for changes agreed on (see test/boundary/README.md).
 *
 * Usage:
 *   node tools/boot-surface.mjs build/local/total-conversion-build.user.js           compare
 *   node tools/boot-surface.mjs build/local/total-conversion-build.user.js --update  record anew
 *   node tools/boot-surface.mjs build/local/total-conversion-build.user.js --plugins build/local/plugins
 *     also loads every plugin built, and compares with test/bundle/surface-plugins.json, which adds window.plugin
 *
 * --plugins may be given more than once, each a directory (its .user.js files, by name), a .txt file (a list of
 * plugin files, one per line) or a plugin file; they load in that order. --out <file> writes the surface found to
 * the file instead of comparing it (tools/community-compat.mjs compares two of them).
 */
import { JSDOM, VirtualConsole } from 'jsdom';
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

const args = process.argv.slice(2);
const flag = args.includes('--update') ? '--update' : undefined;
const valued = new Set(['--plugins', '--out']);
const values = (name) => args.flatMap((arg, i) => (arg === name ? [args[i + 1]] : []));
const file = args.find((arg, i) => !arg.startsWith('--') && !valued.has(args[i - 1]));
const pluginSources = values('--plugins');
const out = values('--out')[0];
// with the plugins, the surface is compared with a snapshot of its own
const SNAPSHOT = new URL(`../test/bundle/${pluginSources.length ? 'surface-plugins.json' : 'surface.json'}`, import.meta.url);

const errors = [];
// the page's promises are Node's: a rejection no one handles is an error of the page, as a browser logs it
process.on('unhandledRejection', (reason) => errors.push(`unhandled rejection: ${String(reason?.message ?? reason).slice(0, 200)}`));
const virtualConsole = new VirtualConsole();
virtualConsole.on('jsdomError', (e) => errors.push(`jsdom: ${String(e.message || e).split('\n')[0]}`));
virtualConsole.on('error', (...args) => errors.push(`console.error: ${args.map(String).join(' ').slice(0, 200)}`));

// accepts any property access or call, and gives itself back: a 2D context jsdom does not have
const anything = () => {
  const target = function () {};
  const proxy = new Proxy(target, {
    get: (_, key) => (key === Symbol.toPrimitive ? () => 0 : key === 'then' ? undefined : proxy),
    set: () => true,
    apply: () => proxy,
  });
  return proxy;
};

const dom = new JSDOM('<!DOCTYPE html><html><head></head><body></body></html>', {
  url: 'https://intel.ingress.com/intel',
  runScripts: 'dangerously',
  pretendToBeVisual: true,
  virtualConsole,
  beforeParse(w) {
    // what the Intel page gives IITC: the agent, and the stock code its parameters are read from
    w.PLAYER = {
      nickname: 'agent',
      team: 'RESISTANCE',
      ap: '1',
      available_invites: 0,
      energy: 0,
      xm_capacity: 1,
      min_ap_for_current_level: '0',
      min_ap_for_next_level: '1',
      verified_level: 8,
    };
    w.Zq = function () {};
    w.Zq.prototype.ab = new w.Function('var h = {"X-CSRFToken": 1}; a.v="0123456789abcdef0123456789abcdef01234567";');
    w.Zr = [8, 8, 8, 8, 7, 7, 7, 6, 6, 5, 4, 4, 3, 2, 2, 1, 1];
    w.Zs = [1, 1, 1, 40, 40, 80, 80, 320, 1000, 2000, 2000, 4000, 8000, 16000, 16000, 32000];
    w.HTMLCanvasElement.prototype.getContext = function (type) {
      return type === '2d' ? (this._stubContext ||= anything()) : null;
    };
    w.matchMedia = () => ({ matches: false, addListener() {}, addEventListener() {} });
    w.scrollTo = () => {};
    // requests of plugins stay pending; not enumerable, so not part of the surface
    Object.defineProperty(w, 'fetch', { value: () => new Promise(() => {}), writable: true, configurable: true });
    w.onerror = (message) => errors.push(`onerror: ${String(message).slice(0, 200)}`);
  },
});

const w = dom.window;
// what a userscript manager tells a script of itself, from its header
const gmInfo = (source) => {
  const header = source.match(/\/\/ ==UserScript==([\s\S]*?)\/\/ ==\/UserScript==/)?.[1] ?? '';
  const field = (name) => header.match(new RegExp(`^//\\s*@${name}\\s+(.*)$`, 'm'))?.[1].trim();
  return {
    scriptHandler: 'boot-surface',
    version: '0',
    // as Tampermonkey gives it, with the whole header
    script: {
      name: field('name'),
      version: field('version'),
      description: field('description'),
      namespace: field('namespace'),
      header: `// ==UserScript==${header}// ==/UserScript==`,
    },
  };
};
const run = (path) => {
  const script = w.document.createElement('script');
  script.textContent = readFileSync(path, 'utf8');
  // not enumerable: the userscript manager's, not part of the surface
  Object.defineProperty(w, 'GM_info', { value: gmInfo(script.textContent), writable: true, configurable: true });
  w.document.body.appendChild(script);
  return script.textContent;
};
const scripts = [run(file)];
await new Promise((resolve) => setTimeout(resolve, 3000));
// the plugins, after IITC has booted: each sets itself up as it loads
const pluginFiles = (source) => {
  if (statSync(source).isDirectory()) {
    return readdirSync(source)
      .filter((name) => name.endsWith('.user.js'))
      .sort()
      .map((name) => join(source, name));
  }
  if (source.endsWith('.txt')) {
    const lines = readFileSync(source, 'utf8')
      .split('\n')
      .map((line) => line.trim());
    // a # starts a comment
    const paths = lines.map((line) => line.replace(/(^|\s)#.*$/, '').trim()).filter(Boolean);
    return paths.map((path) => resolve(dirname(source), path));
  }
  return [source];
};
const plugins = pluginSources.flatMap(pluginFiles);
for (const path of plugins) scripts.push(run(path));
if (plugins.length) await new Promise((resolve) => setTimeout(resolve, 3000));

// what a plugin can tell of a function without calling it: its kind, arity and the enumerable keys of its prototype
const signature = (fn) => {
  const source = Function.prototype.toString.call(fn);
  const kind = /^class\b/.test(source)
    ? 'class'
    : /^async\b/.test(source)
      ? 'async'
      : !('prototype' in fn) && !/\[native code\]/.test(source)
        ? 'arrow'
        : 'function';
  const proto = fn.prototype && typeof fn.prototype === 'object' ? Object.keys(fn.prototype).sort() : [];
  return `function ${kind}/${fn.length}${proto.length ? ` prototype[${proto.join(',')}]` : ''}`;
};

const keys = (object, depth, prefix, out) => {
  for (const key of Object.keys(object).sort()) {
    const value = object[key];
    // ids made of a time and a random part (toolbox buttons) differ at each run
    const name = key.replace(/-\d{10,}-[a-z0-9]+$/, '-<generated>');
    // a timer is pending or not, depending on when the snapshot is taken
    const type = /timer$|timeout$|interval$/i.test(key) && (value === undefined || value === null || typeof value === 'number') ? 'timer' : typeof value;
    out.push(`${prefix}${name}:${typeof value === 'function' ? signature(value) : type}`);
    if (depth > 0 && value && typeof value === 'object' && !Array.isArray(value) && !(value instanceof w.Node))
      keys(value, depth - 1, `${prefix}${name}.`, out);
  }
  return out;
};
const layers = [];
w.map?.eachLayer((layer) => layers.push(`${layer.options?.pane || ''}:${layer.constructor?.name}`));

const surface = {
  booted: Boolean(w.iitcLoaded),
  errors,
  window: keys(w, 0, 'window.', []),
  IITC: keys(w.IITC, 2, 'IITC.', []),
  L: Object.keys(w.L || {}).sort(),
  panes: w.map ? Object.keys(w.map._panes).sort() : [],
  layers: layers.sort(),
  hooks: Object.fromEntries(Object.entries(w._hooks || {}).map(([name, list]) => [name, list.length])),
  // what plugins register with core: highlighters, layers of the layer chooser, toolbox buttons
  highlighters: Object.keys(w._highlighters || {}).sort(),
  layerChooser: w.layerChooser
    ? Object.entries(w.layerChooser.getLayers())
        .flatMap(([kind, list]) => list.map((layer) => `${kind}:${layer.name}`))
        .sort()
    : [],
  toolbox: Object.values(w.IITC.toolbox?.buttons || {})
    .map((button) => String(button.label ?? button.id))
    .sort(),
  // what plugins give each other
  plugin: keys(w.plugin || {}, 2, 'plugin.', []),
};
w.close();

if (out) {
  writeFileSync(out, `${JSON.stringify(surface, null, 1)}\n`);
  console.log(`wrote ${out}`);
  process.exit(0);
}

if (flag === '--update') {
  writeFileSync(SNAPSHOT, `${JSON.stringify(surface, null, 1)}\n`);
  console.log(`recorded ${SNAPSHOT.pathname}`);
  process.exit(0);
}

const expected = JSON.parse(readFileSync(SNAPSHOT, 'utf8'));
const problems = [];
// a build template left as written: esbuild may have joined it into a longer string, where the build no longer
// finds it ('...Built: ' + '@build_date@' becoming one string, say)
const leftover = [...new Set(scripts.join('\n').match(/@(?:include_\w+:[\w./-]+|[a-z]+_[a-z_]+)@/g) || [])];
for (const template of leftover) problems.push(`build template not filled in: ${template}`);
if (!surface.booted) problems.push('did not boot (window.iitcLoaded is not set)');
// errors the snapshot also had are known: plugins that cannot run in jsdom
for (const error of surface.errors) if (!expected.errors.includes(error)) problems.push(`error: ${error}`);
for (const part of ['window', 'IITC', 'L', 'panes', 'layers', 'plugin', 'highlighters', 'layerChooser', 'toolbox']) {
  const now = new Set(surface[part]);
  const before = new Set(expected[part] || []);
  for (const key of before) if (!now.has(key)) problems.push(`${part}: missing ${key}`);
  for (const key of now) if (!before.has(key)) problems.push(`${part}: new ${key}`);
}
for (const name of new Set([...Object.keys(expected.hooks), ...Object.keys(surface.hooks)])) {
  if (expected.hooks[name] !== surface.hooks[name]) problems.push(`hooks: ${name} has ${surface.hooks[name] ?? 0} handlers, was ${expected.hooks[name] ?? 0}`);
}
if (problems.length) {
  console.error(problems.join('\n'));
  console.error(`\n${problems.length} differences from test/bundle/surface.json (run with --update to record intended ones)`);
  process.exit(1);
}
console.log(`boots, and keeps the surface: ${surface.window.length} window, ${surface.IITC.length} IITC, ${surface.L.length} L entries`);
process.exit(0);
