import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';

/**
 * The real Leaflet of the core, in a DOM of its own, for the boundary specs that need Leaflet itself:
 * the other specs run against the stub `L` of test/_mocks.js.
 *
 * Canvases get a context that accepts any call, as jsdom draws nothing.
 */

// accepts any property access or call, and gives itself back
const anything = () => {
  const target = function () {};
  const proxy = new Proxy(target, {
    get: (_, key) => (key === Symbol.toPrimitive ? () => 0 : key === 'then' ? undefined : proxy),
    set: () => true,
    apply: () => proxy,
  });
  return proxy;
};

const stubCanvas = (win) => {
  win.HTMLCanvasElement.prototype.getContext = function () {
    return (this._stubContext ||= anything());
  };
};

let cached;

/**
 * @returns {{L: Object, window: Window}} Leaflet, and the window it runs in
 */
export const realLeaflet = () => {
  if (cached) return cached;
  const dom = new JSDOM('<!DOCTYPE html><html><body></body></html>', { runScripts: 'outside-only', pretendToBeVisual: true });
  const win = dom.window;
  stubCanvas(win);
  // the core creates its canvases in the document of test/_mocks.js
  stubCanvas(globalThis.document.defaultView);
  win.eval(readFileSync(new URL('../../core/external/leaflet-src.js', import.meta.url), 'utf8'));
  cached = { L: win.L, window: win };
  return cached;
};

/**
 * A map of the given size in pixels, in the DOM of Leaflet; jsdom has no layout, so the size is set by hand
 */
export const createMap = (L, win, { width = 800, height = 600, center = [36.1, 140.1], zoom = 15 } = {}) => {
  const container = win.document.createElement('div');
  Object.defineProperty(container, 'clientWidth', { value: width });
  Object.defineProperty(container, 'clientHeight', { value: height });
  win.document.body.appendChild(container);
  const map = L.map(container, { zoomAnimation: false, fadeAnimation: false, markerZoomAnimation: false, inertia: false });
  map.setView(center, zoom, { animate: false });
  return map;
};

/**
 * The CSS of the label classes of the Portal Names and Portal Levels plugins, added once to the DOM of Leaflet
 */
export const addLabelCss = (win) => {
  if (win.document.getElementById('label-css')) return;
  const css = win.document.createElement('style');
  css.id = 'label-css';
  css.textContent = `
    .plugin-portal-names { color: #FFFFBB; font-size: 11px; line-height: 12px; text-align: center; padding: 2px; overflow: hidden;
      -webkit-line-clamp: 2; text-shadow: 0 0 1px black, 0 0 1em black, 0 0 0.2em black; pointer-events: none; }
    .plugin-portal-level-numbers { font-size: 10px; color: #FFFFBB; font-family: monospace; text-align: center;
      text-shadow: 0 0 1px black, 0 0 1em black, 0 0 0.2em black; pointer-events: none; }`;
  win.document.head.appendChild(css);
};

/**
 * L.CanvasIconLayer, the canvas marker layer of the ornaments, loaded once into the DOM of Leaflet as the core
 * loads it (core/code/boot.js)
 */
export const canvasIconLayer = (L, win) => {
  if (!L.CanvasIconLayer) {
    const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
    win.eval(
      `L.CanvasIconLayer = (function (module) {\n${read('../../core/external/rbush.min.js')}\n${read('../../core/external/leaflet.canvas-markers.js')}\nreturn module;\n})({}).exports(L);`
    );
  }
  return L.CanvasIconLayer;
};

// z-index Leaflet gives its panes in its CSS, which jsdom does not load
const PANE_Z = { tilePane: 200, overlayPane: 400, shadowPane: 500, markerPane: 600, tooltipPane: 650, popupPane: 700 };

/**
 * The element a pointer event at a container point lands on, as a browser finds it among the canvases of the
 * map, which all cover the view: the last one of the highest pane that takes pointer events, else the map
 * container. jsdom has no layout to hit test.
 */
export const topmostCanvas = (map) => {
  const win = map.getContainer().ownerDocument.defaultView;
  const zOf = (el) => {
    const pane = el.closest('.leaflet-pane');
    if (!pane) return 0;
    const inline = parseInt(pane.style.zIndex, 10);
    if (!isNaN(inline)) return inline;
    const name = Object.keys(map._panes).find((key) => map._panes[key] === pane);
    return PANE_Z[name] || 0;
  };
  const canvases = [...map.getContainer().querySelectorAll('canvas')]
    .filter((c) => win.getComputedStyle(c).pointerEvents !== 'none' && win.getComputedStyle(c).display !== 'none')
    .map((c, i) => ({ c, i, z: zOf(c) }))
    .sort((a, b) => a.z - b.z || a.i - b.i);
  return canvases.length ? canvases[canvases.length - 1].c : map.getContainer();
};
