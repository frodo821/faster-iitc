# Converting core modules to TypeScript

Core moves to TypeScript one module at a time, with JavaScript and TypeScript side by side in `core/code`.
Plugins, ours and others', must keep working unchanged.

## What must not change

Anything core exposes on `window` — directly, through legacy aliases (`IITC.registerLegacyAliases`), or through
`IITC.*` — keeps its interface:

- the names and types of properties, functions and objects plugins read or replace;
- the kind of each function: a constructor stays a plain `function` with its methods assigned to its prototype
  (not an ES `class`: plugins call constructors with `.call(this)` to extend them, and read the prototype); a
  synchronous function stays synchronous, an arrow stays an arrow;
- the arity (`fn.length`): no default parameters where the original had plain ones; use `param?: T` instead;
- the names of free identifiers in function bodies (`log`, `window`, globals): plugins patch core functions
  through `toString()` and `eval`.

The formatting of the compiled source may differ, and the inside of a function may be rewritten.

`npm run test:bundle` checks the surface: it boots the built userscript and compares `window`, `IITC` (two
levels), `L`, the panes, layers and hooks, and of every function its kind, arity and enumerable prototype keys,
with `test/bundle/surface.json`, recorded from the build before the rewrite. Do not run it with `--update`.

## Steps for a module

1. **Boundary tests first.** If what plugins see of the module is not yet covered by `test/boundary/*.spec.js`,
   write those tests against the current JavaScript, and check they pass on upstream too: copy `test/boundary`
   into a worktree of `origin/master` (with `node_modules` linked) and run
   `IITC_BOUNDARY_BASELINE=upstream npx mocha -r test/_mocks.js --exit "test/boundary/<file>.spec.js"` there.
   A test that must differ from upstream reads its expectation from `test/boundary/deviations.js`.
2. `git mv core/code/<name>.js core/code/<name>.ts`, and add types. Specs keep importing `<name>.js`; tsx finds
   the `.ts`.
3. Declare what the module puts on the globals, in the module itself:

   ```ts
   declare global {
     interface Window {
       addHook(event: string, callback: HookCallback): void;
     }
     interface IITCNamespace {
       statusbar: Statusbar;
     }
     interface IITCMap {
       Cache: CacheConstructor;
     }
   }
   ```

   Add a namespace interface to `core/types/globals.d.ts` only when a new top-level namespace needs one, e.g.
   `IITCPortal` for `IITC.portal`. Members not declared stay `any`.
4. Remove the module's own use of jQuery and jQuery UI where the DOM does the same; keep the behavior, including
   the events plugins may listen to. `$`/`jQuery` stay global for plugins. A jQuery object that core *gives*
   plugins (returns, passes to a hook, stores on a global) stays a jQuery object.
5. Drop the `/* global ... -- eslint */` line.
6. Check: `npm run typecheck`, `npx eslint core test tools`, `npm test`, `npm run test:bundle`.

## Rules of the build

`tools/build-core.mjs` compiles each module alone and wraps it in a function with its own `log`; nothing is
bundled. So:

- modules share only globals; `import` between them may bring types only (`import type`);
- use only syntax that erases to the same code: no `enum`, no `namespace`, no parameter properties;
- the modules still run in file-name order, after `utils_polyfills`.

## Types

`strict` is on. Prefer precise types for what the module defines; `any` is acceptable, with a short
`eslint-disable-next-line @typescript-eslint/no-explicit-any -- reason` comment, for data straight from the
Intel server or from plugins, until it gets its own type. Type data structures in the module that owns them.

# Converting plugins

A plugin in `plugins/` may be written in TypeScript too: `git mv plugins/<name>.js plugins/<name>.ts`. The build
compiles the code below the metablock with `tools/compile-ts.mjs` (types removed, nothing else), then wraps it as
before. The same rules hold as for core, and these:

- The metablock stays first, as `//` comments, followed by an empty line.
- `setup` and `changelog` keep their names (the wrapper reads them); they may become `const`. Drop the
  `/* exported ... */` and `/* global ... */` lines.
- What a plugin puts on `window.plugin` is its interface to other plugins and to users' own scripts: keep its
  shape (a function namespace stays a function, an object stays an object), the kind and arity of its functions,
  and the free names in their bodies. Declare it in the plugin:

  ```ts
  declare global {
    interface IITCPlugins {
      compAPStats: CompAPStats;
    }
  }
  ```

- Types may come from core and from other plugins with `import type` (`'../core/code/portal_marker'`); nothing else
  may be imported.
- Remove the plugin's own use of jQuery where the DOM does the same; keep jQuery UI dialogs (`window.dialog`) and
  anything handed to other plugins.
- `npm run test:bundle` boots every built plugin after core and compares `window.plugin` (two levels) and the rest
  with `test/bundle/surface-plugins.json`, recorded with the plugins in JavaScript. Errors the snapshot lists are
  plugins that cannot run in jsdom; a new one fails the check.
- Logic worth testing (calculations, parsing, stored formats) gets a spec in `test/plugins/<name>.spec.js` written
  against the JavaScript first, importing the plugin source (`../../plugins/<name>.js`; tsx finds the `.ts` later).
