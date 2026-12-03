/**
 * The globals core shares with plugins, and the ones the build gives each module.
 *
 * The namespaces start loose: a module converted to TypeScript adds the members it defines, with
 * `declare global { interface IITCMap { Cache: CacheConstructor } }` and the like. Members not declared yet are `any`.
 */

/* eslint-disable @typescript-eslint/no-explicit-any -- members of modules not converted yet */

declare global {
  /** `IITC`, the root of the core API shared with plugins. */
  interface IITCNamespace {
    [key: string]: any;
    map: IITCMap;
  }

  /** `IITC.map`: map data, its requests, cache and rendering. */
  interface IITCMap {
    [key: string]: any;
  }

  const IITC: IITCNamespace;

  /** The logger of the module, named after its file (see tools/build-core.mjs). */
  const log: Logger;

  /** The ulog factory the build wraps core in. */
  function ulog(name: string): Logger;

  interface Logger {
    debug(...args: unknown[]): void;
    log(...args: unknown[]): void;
    info(...args: unknown[]): void;
    warn(...args: unknown[]): void;
    error(...args: unknown[]): void;
  }

  /**
   * `window.plugin`: the namespaces of plugins, which they share with each other. A plugin in TypeScript adds its
   * own, with `declare global { interface IITCPlugins { bookmarks: Bookmarks } }`.
   */
  interface IITCPlugins {
    [key: string]: any;
  }

  /** What the build passes a plugin as it boots (see pluginwrapper.py), shared with core as `script_info`. */
  const plugin_info: { script?: { version?: string; name?: string; description?: string }; [key: string]: any };

  interface Window {
    // the window properties core and plugins share: declared by their modules as they are converted
    [key: string]: any;
    plugin: IITCPlugins;
  }
}

export {};
