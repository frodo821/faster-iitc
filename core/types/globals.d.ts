/**
 * The globals core shares with plugins, and the ones the build gives each module.
 *
 * They start loose, and get their real types as the modules that define them are converted to TypeScript.
 */

declare global {
  /** The root of the core API, shared with plugins. */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const IITC: any;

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

  interface Window {
    // the window properties core and plugins share: typed as their modules are converted
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    [key: string]: any;
  }
}

export {};
