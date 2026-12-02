/**
 * @file Misc polyfills
 *
 * @module utils_polyfills
 */

declare global {
  interface String {
    /** The string with its first character upper case, and the rest lower case. */
    capitalize(): string;
  }
}

// the prefixed form of Element.matches of older browsers
type LegacyElement = Element & { msMatchesSelector?: Element['matches'] };

if (!String.prototype.capitalize) {
  Object.defineProperty(String.prototype, 'capitalize', {
    value: function () {
      return this.charAt(0).toUpperCase() + this.slice(1).toLowerCase();
    },
  });
}

// https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/String/startsWith#polyfill
if (!String.prototype.startsWith) {
  Object.defineProperty(String.prototype, 'startsWith', {
    value: function (this: string, search: string, rawPos: number) {
      const pos = rawPos > 0 ? rawPos | 0 : 0;
      return this.substring(pos, pos + search.length) === search;
    },
  });
}

// https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Math/trunc#polyfill
// (required for KitKat support)
if (!Math.trunc) {
  Math.trunc = function (v) {
    return v < 0 ? Math.ceil(v) : Math.floor(v);
  };
}

// https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Array/find#polyfill
// https://tc39.github.io/ecma262/#sec-array.prototype.find
if (!Array.prototype.find) {
  Object.defineProperty(Array.prototype, 'find', {
    value: function (this: unknown[], predicate: (value: unknown, index: number, obj: unknown[]) => unknown) {
      // 1. Let O be ? ToObject(this value).
      if (this === null) {
        throw TypeError('"this" is null or not defined');
      }

      const o = Object(this);

      // 2. Let len be ? ToLength(? Get(O, "length")).
      const len = o.length >>> 0;

      // 3. If IsCallable(predicate) is false, throw a TypeError exception.
      if (typeof predicate !== 'function') {
        throw TypeError('predicate must be a function');
      }

      // 4. If thisArg was supplied, let T be thisArg; else let T be undefined.
      // eslint-disable-next-line prefer-rest-params -- thisArg is not a parameter: find takes one (length 1)
      const thisArg = arguments[1];

      // 5. Let k be 0.
      let k = 0;

      // 6. Repeat, while k < len
      while (k < len) {
        // a. Let Pk be ! ToString(k).
        // b. Let kValue be ? Get(O, Pk).
        // c. Let testResult be ToBoolean(? Call(predicate, T, « kValue, k, O »)).
        // d. If testResult is true, return kValue.
        const kValue = o[k];
        if (predicate.call(thisArg, kValue, k, o)) {
          return kValue;
        }
        // e. Increase k by 1.
        k++;
      }

      // 7. Return undefined.
      return undefined;
    },
    configurable: true,
    writable: true,
  });
}

// https://developer.mozilla.org/en-US/docs/Web/API/Element/closest#polyfill
if (!Element.prototype.matches) {
  Element.prototype.matches = ((Element.prototype as LegacyElement).msMatchesSelector || Element.prototype.webkitMatchesSelector) as Element['matches'];
}

if (!Element.prototype.closest) {
  Element.prototype.closest = function (this: Element, s: string) {
    // eslint-disable-next-line @typescript-eslint/no-this-alias -- the element to start from
    let el: Element | null = this;

    do {
      if (Element.prototype.matches.call(el, s)) return el;
      el = el.parentElement || (el.parentNode as Element | null);
    } while (el !== null && el.nodeType === 1);
    return null;
  };
}

// https://github.com/KhaledElAnsari/String.prototype.padStart/blob/master/index.js
if (!String.prototype.padStart) {
  String.prototype.padStart = function (this: string, targetLength: number, padString?: string) {
    targetLength = Math.floor(targetLength) || 0;
    if (targetLength < this.length) return String(this);

    padString = padString ? String(padString) : ' ';

    let pad = '';
    const len = targetLength - this.length;
    let i = 0;
    while (pad.length < len) {
      if (!padString[i]) {
        i = 0;
      }
      pad += padString[i];
      i++;
    }

    return pad + String(this).slice(0);
  };
}

// Android System WebView before 93
if (!Object.hasOwn) {
  Object.defineProperty(Object, 'hasOwn', {
    value: (object: object, key: PropertyKey) => Object.prototype.hasOwnProperty.call(object, key),
    configurable: true,
    writable: true,
  });
}

// Android System WebView before 85
if (!String.prototype.replaceAll) {
  Object.defineProperty(String.prototype, 'replaceAll', {
    value: function (this: string, search: string | RegExp, replacement: string) {
      if (search instanceof RegExp) {
        if (!search.global) throw new TypeError('replaceAll must be called with a global RegExp');
        return this.replace(search, replacement);
      }
      const escaped = String(search).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      return this.replace(new RegExp(escaped, 'g'), replacement);
    },
    configurable: true,
    writable: true,
  });
}

// Android System WebView before 86
[Element, Document, DocumentFragment].forEach((type) => {
  if ((type.prototype as Partial<ParentNode>).replaceChildren) return;
  Object.defineProperty(type.prototype, 'replaceChildren', {
    value: function (this: ParentNode, ...nodes: (Node | string)[]) {
      while (this.lastChild) this.removeChild(this.lastChild);
      this.append(...nodes);
    },
    configurable: true,
    writable: true,
  });
});

// Android System WebView before 98
// Copies plain data: primitives, plain objects, arrays, Date, RegExp, Map and Set, keeping shared and
// circular references; any other object comes back as a plain object of its own enumerable properties
if (typeof window.structuredClone !== 'function') {
  /* eslint-disable @typescript-eslint/no-explicit-any -- copies any data, as structuredClone does */
  window.structuredClone = (value: any) => {
    const copies = new Map<unknown, any>();
    const clone = (item: any): any => {
      if (typeof item === 'function' || typeof item === 'symbol') {
        throw new DOMException(`${String(item)} could not be cloned.`, 'DataCloneError');
      }
      if (item === null || typeof item !== 'object') return item;
      if (copies.has(item)) return copies.get(item);

      let copy: any;
      if (item instanceof Date) copy = new Date(item.getTime());
      else if (item instanceof RegExp) copy = new RegExp(item.source, item.flags);
      else if (item instanceof Map) copy = new Map();
      else if (item instanceof Set) copy = new Set();
      else if (Array.isArray(item)) copy = new Array(item.length);
      else copy = {};
      copies.set(item, copy);

      if (item instanceof Map) item.forEach((entry, key) => copy.set(clone(key), clone(entry)));
      else if (item instanceof Set) item.forEach((entry) => copy.add(clone(entry)));
      else if (!(item instanceof Date || item instanceof RegExp)) {
        Object.keys(item).forEach((key) => (copy[key] = clone(item[key])));
      }
      return copy;
    };
    return clone(value);
  };
  /* eslint-enable @typescript-eslint/no-explicit-any */
}
