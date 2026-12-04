// @author         rongou
// @name           Portal Level Numbers
// @category       Layer
// @version        0.2.5
// @description    Show portal level numbers on map.

import type { PortalMarker } from '../core/code/portal_marker';

interface PortalLevelNumbers {
  (): void;
  ICON_SIZE: number;
  MOBILE_SCALE: number;
  levelLayers: Record<string, L.Marker>;
  levelLayerGroup: L.LayerGroup | null;
  timer?: ReturnType<typeof setTimeout>;
  setupCSS(): void;
  removeLabel(guid: string): void;
  addLabel(guid: string, latLng: L.LatLngExpression): void;
  updatePortalLabels(): void;
  delayedUpdatePortalLabels(wait: number): void;
}

declare global {
  interface IITCPlugins {
    portalLevelNumbers: PortalLevelNumbers;
  }
}

const changelog = [
  { version: '0.2.5', changes: ['Refactoring: update Leaflet API usage'] },
  {
    version: '0.2.4',
    changes: ['Refactoring: fix eslint'],
  },
  {
    version: '0.2.3',
    changes: ['Version upgrade due to a change in the wrapper: plugin icons are now vectorized'],
  },
  {
    version: '0.2.2',
    changes: ['Version upgrade due to a change in the wrapper: added plugin icon'],
  },
];

// use own namespace for plugin
window.plugin.portalLevelNumbers = function () {} as PortalLevelNumbers;

window.plugin.portalLevelNumbers.ICON_SIZE = 12;
window.plugin.portalLevelNumbers.MOBILE_SCALE = 1.5;

window.plugin.portalLevelNumbers.levelLayers = {};
window.plugin.portalLevelNumbers.levelLayerGroup = null;

window.plugin.portalLevelNumbers.setupCSS = function () {
  const style = document.createElement('style');
  style.type = 'text/css';
  style.textContent =
    '.plugin-portal-level-numbers {\
            font-size: 10px;\
            color: #FFFFBB;\
            font-family: monospace;\
            text-align: center;\
            text-shadow: 0 0 1px black, 0 0 1em black, 0 0 0.2em black;\
            pointer-events: none;\
            -webkit-text-size-adjust:none;\
          }';
  document.head.append(style);
};

window.plugin.portalLevelNumbers.removeLabel = function (guid) {
  const previousLayer = window.plugin.portalLevelNumbers.levelLayers[guid];
  if (previousLayer) {
    window.plugin.portalLevelNumbers.levelLayerGroup!.removeLayer(previousLayer);
    delete window.plugin.portalLevelNumbers.levelLayers[guid];
  }
};

window.plugin.portalLevelNumbers.addLabel = function (guid, latLng) {
  // remove old layer before updating
  window.plugin.portalLevelNumbers.removeLabel(guid);

  // add portal level to layers
  const p: PortalMarker = window.portals[guid];
  const levelNumber = p.options.level;
  const level = new L.Marker(latLng, {
    icon: new L.DivIcon({
      className: 'plugin-portal-level-numbers',
      iconSize: [window.plugin.portalLevelNumbers.ICON_SIZE, window.plugin.portalLevelNumbers.ICON_SIZE],
      // a number, as Leaflet sets it as innerHTML
      html: levelNumber as unknown as string,
    }),
    guid: guid,
    interactive: false,
  } as L.MarkerOptions);
  window.plugin.portalLevelNumbers.levelLayers[guid] = level;
  level.addTo(window.plugin.portalLevelNumbers.levelLayerGroup!);
};

window.plugin.portalLevelNumbers.updatePortalLabels = function () {
  const SQUARE_SIZE = L.Browser.mobile
    ? (window.plugin.portalLevelNumbers.ICON_SIZE + 3) * window.plugin.portalLevelNumbers.MOBILE_SCALE
    : window.plugin.portalLevelNumbers.ICON_SIZE + 3;

  // as this is called every time layers are toggled, there's no point in doing it when the layer is off
  if (!window.map.hasLayer(window.plugin.portalLevelNumbers.levelLayerGroup!)) {
    return;
  }

  // the portals added to the map and that have a level set, their points and levels
  const guids: string[] = [];
  const xs: number[] = [];
  const ys: number[] = [];
  const levels: number[] = [];
  for (const guid in window.portals) {
    const p = window.portals[guid] as PortalMarker & { _map?: L.Map };
    if (p._map && p.options.data.level !== undefined) {
      const point = window.map.project(p.getLatLng());
      guids.push(guid);
      xs.push(point.x);
      ys.push(point.y);
      levels.push(p.options.level);
    }
  }

  // A portal's level is not shown when another portal in the square around it (twice the label's size, so that two
  // labels do not overlap) has a level as high, unless that portal lost its own label already. The portals are gone
  // through in the order of window.portals, so a portal later in it has not lost its label yet. The portals are put
  // in a grid of cells the size of half the square, so only those in the cells the square touches are tested.
  // (They were to be grouped into buckets by L.Points, but an L.Point made of an array has no coordinates, so all of
  // them were in one bucket, keyed 'Point(NaN, NaN)', and each pair was tested: with the thousands of portals of a
  // city, a third of a second each time the map moved. Which labels are shown is kept as it was.)
  const grid = new Map<number, Map<number, number[]>>();
  for (let i = 0; i < guids.length; i++) {
    const cx = Math.floor(xs[i] / SQUARE_SIZE);
    const cy = Math.floor(ys[i] / SQUARE_SIZE);
    let row = grid.get(cy);
    if (!row) grid.set(cy, (row = new Map()));
    const cell = row.get(cx);
    if (cell) cell.push(i);
    else row.set(cx, [i]);
  }

  const covered = new Uint8Array(guids.length);
  for (let i = 0; i < guids.length; i++) {
    // the bounds contain their edges, as L.Bounds.contains does
    const minX = xs[i] - SQUARE_SIZE;
    const maxX = xs[i] + SQUARE_SIZE;
    const minY = ys[i] - SQUARE_SIZE;
    const maxY = ys[i] + SQUARE_SIZE;
    for (let cy = Math.floor(minY / SQUARE_SIZE), lastY = Math.floor(maxY / SQUARE_SIZE); cy <= lastY && !covered[i]; cy++) {
      const row = grid.get(cy);
      if (!row) continue;
      for (let cx = Math.floor(minX / SQUARE_SIZE), lastX = Math.floor(maxX / SQUARE_SIZE); cx <= lastX && !covered[i]; cx++) {
        const cell = row.get(cx);
        if (!cell) continue;
        for (const j of cell) {
          // another portal within the square, with a level as high, that still has its label
          if (j !== i && !covered[j] && !(levels[i] > levels[j]) && xs[j] >= minX && xs[j] <= maxX && ys[j] >= minY && ys[j] <= maxY) {
            covered[i] = 1;
            break;
          }
        }
      }
    }
  }

  const wanted = new Set<string>();
  for (let i = 0; i < guids.length; i++) if (!covered[i]) wanted.add(guids[i]);

  // remove any not wanted
  for (const guid in window.plugin.portalLevelNumbers.levelLayers) {
    if (!wanted.has(guid)) {
      window.plugin.portalLevelNumbers.removeLabel(guid);
    }
  }

  // and add those we do
  for (const guid of wanted) {
    window.plugin.portalLevelNumbers.addLabel(guid, window.portals[guid].getLatLng());
  }
};

// as calculating portal marker visibility can take some time when there's lots of portals shown, we'll do it on
// a short timer. this way it doesn't get repeated so much
window.plugin.portalLevelNumbers.delayedUpdatePortalLabels = function (wait) {
  if (window.plugin.portalLevelNumbers.timer === undefined) {
    window.plugin.portalLevelNumbers.timer = setTimeout(function () {
      window.plugin.portalLevelNumbers.timer = undefined;
      window.plugin.portalLevelNumbers.updatePortalLabels();
    }, wait * 1000);
  }
};

const setup = function () {
  window.plugin.portalLevelNumbers.setupCSS();

  window.plugin.portalLevelNumbers.levelLayerGroup = new L.LayerGroup();
  window.layerChooser.addOverlay(window.plugin.portalLevelNumbers.levelLayerGroup, 'Portal Levels');

  window.addHook('requestFinished', function () {
    setTimeout(function () {
      window.plugin.portalLevelNumbers.delayedUpdatePortalLabels(3.0);
    }, 1);
  });
  window.addHook('mapDataRefreshEnd', function () {
    window.plugin.portalLevelNumbers.delayedUpdatePortalLabels(0.5);
  });
  window.map.on('overlayadd overlayremove', function () {
    setTimeout(function () {
      window.plugin.portalLevelNumbers.delayedUpdatePortalLabels(1.0);
    }, 1);
  });
};
