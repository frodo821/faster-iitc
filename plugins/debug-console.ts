// @author         jaiperdu
// @name           Debug console tab
// @category       Debug
// @version        0.3.0
// @description    Add a debug console tab

type ConsoleMethod = 'log' | 'warn' | 'error' | 'debug' | 'info';
type LogLevel = 'error' | 'warn' | 'info' | 'log' | 'debug' | 'trace';

interface DebugTab {
  create(): void;
  renderLine(errorType: string, args: ArrayLike<unknown>): void;
  console: Record<ConsoleMethod, (...args: unknown[]) => void>;
  renderDetails(): void;
  printStackTrace(): string | undefined;
  show(): void;
}

/** `window.debug`, the API of older versions. */
interface LegacyDebug {
  (): void;
  renderDetails: DebugTab['renderDetails'];
  printStackTrace: DebugTab['printStackTrace'];
  console: {
    (): void;
    show: DebugTab['show'];
    renderLine(text: unknown, errorType: string): void;
    log: DebugTab['console']['log'];
    warn: DebugTab['console']['warn'];
    error: DebugTab['console']['error'];
  };
}

/** The ulog logger of core, as far as the sink below meets it: its level, and where it writes. */
interface UlogLogger {
  level: number | string;
  con(): Record<LogLevel, (...args: unknown[]) => void>;
}

declare global {
  interface Window {
    debug: LegacyDebug;
  }
  interface IITCPlugins {
    debug: DebugTab;
  }
}

const changelog = [
  {
    version: '0.3.0',
    changes: [
      'Fix auto-scroll to the bottom',
      'Do not let a failed log line break the code that logged it',
      'Show the message and stack of logged errors instead of {}',
      'Capture messages logged through ulog, not just console.* calls',
      'Add per-level filter buttons, with debug hidden by default; hidden levels are kept and can be shown again',
    ],
  },
  {
    version: '0.2.0',
    changes: [
      'Use channel new API',
      'Handle multiline messages',
      'Handle errors when serializing logged objects',
      'Version upgrade due to a change in the wrapper: plugin icons are now vectorized',
    ],
  },
  {
    version: '0.1.1',
    changes: ['Version upgrade due to a change in the wrapper: added plugin icon'],
  },
];

const debugTab = {} as DebugTab;

// ulog level numbers, compared against the browser console threshold
const LEVELS: Record<LogLevel, number> = { error: 1, warn: 2, info: 3, log: 4, debug: 5, trace: 6 };
const ROW_TYPES: Record<LogLevel, string> = { error: 'error', warn: 'warning', info: 'info', log: 'log', debug: 'debug', trace: 'debug' };
// row type with the button label
const FILTERS = [
  { type: 'error', label: 'errors' },
  { type: 'warning', label: 'warnings' },
  { type: 'info', label: 'info' },
  { type: 'log', label: 'logs' },
  { type: 'debug', label: 'debug' },
];
const FILTER_KEY = 'plugin-debug-console-hidden';
const MAX_ROWS = 2000;

let nativeConsole: Console | undefined;
// core logs its internal diagnostics at debug level, so start with that noise folded away
let hidden: Record<string, boolean> = { debug: true };

// DEBUGGING TOOLS ///////////////////////////////////////////////////
// meant to be used from browser debugger tools and the like.

debugTab.create = function () {
  IITC.chat.addChannel({
    id: 'debug',
    name: 'Debug',
    inputPrompt: 'debug:',
    inputClass: 'debug',
    sendMessage: function (_: unknown, msg: string) {
      let result;
      try {
        result = eval('(' + msg + ')');
      } catch (e) {
        if ((e as Error).stack) {
          console.error((e as Error).stack);
        }
        throw e; // to trigger native error message
      }
      if (result !== undefined) {
        console.log(result);
      }
    },
  });
};

function saveFilters() {
  try {
    localStorage[FILTER_KEY] = JSON.stringify(
      FILTERS.filter(function (filter) {
        return hidden[filter.type];
      }).map(function (filter) {
        return filter.type;
      })
    );
  } catch {
    // the filter still applies, it just will not be remembered
  }
}

function loadFilters() {
  try {
    const stored = localStorage[FILTER_KEY];
    if (!stored) return;
    hidden = {};
    JSON.parse(stored).forEach(function (type: string) {
      hidden[type] = true;
    });
  } catch {
    // malformed state, keep the defaults
  }
}

function applyFilters(container: HTMLElement) {
  FILTERS.forEach(function (filter) {
    container.classList.toggle('hide-' + filter.type, !!hidden[filter.type]);
  });
}

function buildFilterBar(container: HTMLElement) {
  const bar = document.createElement('div');
  bar.className = 'debug-filters';

  FILTERS.forEach(function (filter) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = filter.type;
    button.textContent = filter.label;
    button.dataset.popover = 'Toggle ' + filter.label;
    button.classList.toggle('off', !!hidden[filter.type]);
    button.addEventListener('click', function () {
      hidden[filter.type] = !hidden[filter.type];
      button.classList.toggle('off', !!hidden[filter.type]);
      applyFilters(container);
      saveFilters();
    });
    bar.append(button);
  });

  container.insertBefore(bar, container.firstChild);
  applyFilters(container);
}

debugTab.renderLine = function (errorType, args) {
  // Convert arguments to an array
  const values: unknown[] = Array.prototype.slice.call(args);
  const parts: unknown[] = [];

  // JSON.stringify renders an Error as {}: name/message/stack are non-enumerable
  function errorToText(e: Error) {
    const head = String(e);
    const stack = e.stack ? String(e.stack) : '';
    if (!stack) return head;
    // Chrome heads the stack with "Name: message"; Firefox and Safari list frames only
    return stack.indexOf(head) === 0 ? stack : head + '\n' + stack;
  }

  // Function to safely stringify objects with depth limitation
  function safeStringify(obj: unknown, depth = 5) {
    const cache: unknown[] = [];
    return JSON.stringify(obj, function (key, value) {
      if (value instanceof Error) {
        return errorToText(value);
      }
      if (typeof value === 'object' && value !== null) {
        // Detect circular references or if the depth exceeds the limit
        if (cache.indexOf(value) !== -1 || cache.length > depth) {
          return '[Circular]'; // Return a placeholder for circular references
        }
        // Store object in cache for future reference
        cache.push(value);
      }
      return value;
    });
  }

  values.forEach(function (v) {
    if (v instanceof Error) {
      v = errorToText(v);
    } else if (typeof v !== 'string' && typeof v !== 'number') {
      // If v is not a string or number, attempt to stringify
      try {
        v = safeStringify(v);
      } catch {
        // In case of error, return error message with the object's string representation
        v = 'error rendering: ' + String(v);
      }
    }
    // Add the value to the text array
    parts.push(v);
  });

  // Join text array into a single string with spaces between values
  const text = parts.join(' ');

  // Time element creation
  const time = document.createElement('time');
  const d = new Date();
  time.textContent = d.toLocaleTimeString();
  time.dataset.popover = IITC.utils.unixTimeToDateTimeString(d.getTime(), true) as string;
  time.dataset.timestamp = String(d.getTime());

  // Type element creation (for log type)
  const type = document.createElement('mark');
  type.textContent = errorType;
  type.className = errorType;

  // Text element creation (for the log message)
  const pre = document.createElement('pre');
  pre.textContent = text;

  const debugContainer = document.getElementById('chatdebug')!;
  if (!debugContainer.querySelector('.debug-filters')) buildFilterBar(debugContainer);
  const scrollBefore = IITC.utils.scrollBottom(debugContainer);

  // Insert a new row in the debug table
  const table = debugContainer.querySelector('table')!;
  const row = table.insertRow();
  row.className = errorType;
  row.insertCell().append(time);
  row.insertCell().append(type);
  row.insertCell().append(pre);

  while (table.rows.length > MAX_ROWS) {
    table.deleteRow(0);
  }

  IITC.chat.keepScrollPosition(debugContainer, scrollBefore, false);
};

// these take all their arguments as given, as console.* do
/* eslint-disable prefer-rest-params, prefer-spread */
debugTab.console = {} as DebugTab['console'];
debugTab.console.log = function () {
  debugTab.renderLine('log', arguments);
};

debugTab.console.warn = function () {
  debugTab.renderLine('warning', arguments);
};

debugTab.console.error = function () {
  debugTab.renderLine('error', arguments);
};

debugTab.console.debug = function () {
  debugTab.renderLine('debug', arguments);
};

debugTab.console.info = function () {
  debugTab.renderLine('info', arguments);
};

function overwriteNative() {
  nativeConsole = window.console;
  window.console = L.extend({}, window.console);

  function overwrite(which: ConsoleMethod) {
    window.console[which] = function () {
      if (nativeConsole) {
        nativeConsole[which].apply(nativeConsole, arguments as unknown as unknown[]);
      }
      try {
        debugTab.console[which].apply(debugTab.console, arguments as unknown as unknown[]);
      } catch {
        // never break the caller: console.* is called from arbitrary code
      }
    };
  }

  overwrite('log');
  overwrite('warn');
  overwrite('error');
  overwrite('debug');
  overwrite('info');
}

// ulog binds whatever con() returns at logger creation, so a private sink gives this tab every
// level while the console keeps its threshold; assigning the level rebinds the existing loggers
function installLogSink() {
  if (!window.log) return;
  // the root logger is ulog itself
  const logger = window.log as unknown as UlogLogger;

  let consoleLevel = logger.level as number;
  // ?debug=<module> raises the level for a single module, which a flat threshold cannot express
  if (consoleLevel < LEVELS.debug && (/[?&]debug=/.test(location.search) || localStorage.debug)) {
    consoleLevel = LEVELS.debug;
  }

  const sink = {} as ReturnType<UlogLogger['con']>;
  (Object.keys(LEVELS) as LogLevel[]).forEach(function (method) {
    sink[method] = function () {
      try {
        debugTab.renderLine(ROW_TYPES[method], arguments);
      } catch {
        // never break the caller: log.* is called from arbitrary code
      }
      if (nativeConsole && LEVELS[method] <= consoleLevel) {
        (nativeConsole[method] || nativeConsole.log).apply(nativeConsole, arguments as unknown as unknown[]);
      }
    };
  });

  logger.con = function () {
    return sink;
  };
  logger.level = 'trace';
}
/* eslint-enable prefer-rest-params, prefer-spread */

// Old API utils
debugTab.renderDetails = function () {
  debugTab.console.log('portals: ' + Object.keys(window.portals).length);
  debugTab.console.log('links:   ' + Object.keys(window.links).length);
  debugTab.console.log('fields:  ' + Object.keys(window.fields).length);
};

debugTab.printStackTrace = function () {
  const e = new Error('dummy');
  debugTab.console.error(e.stack);
  return e.stack;
};

debugTab.show = function () {
  IITC.chat.show('debug');
};

function setup() {
  window.plugin.debug = debugTab;
  loadFilters();
  debugTab.create();
  overwriteNative();
  installLogSink();

  const style = document.createElement('style');
  style.type = 'text/css';
  style.textContent = '@include_string:debug-console.css@';
  document.head.append(style);

  // emulate old API
  window.debug = function () {} as LegacyDebug;
  window.debug.renderDetails = debugTab.renderDetails;
  window.debug.printStackTrace = debugTab.printStackTrace;
  window.debug.console = function () {} as LegacyDebug['console'];
  window.debug.console.show = debugTab.show;
  window.debug.console.renderLine = function (text: unknown, errorType: string) {
    return debugTab.renderLine(errorType, [text]);
  };
  window.debug.console.log = debugTab.console.log;
  window.debug.console.warn = debugTab.console.warn;
  window.debug.console.error = debugTab.console.error;
}

setup.priority = 'boot';
