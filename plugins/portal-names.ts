// @author         ZasoGD
// @name           Portal Names
// @category       Layer
// @version        0.2.5
// @description    Show portal names on the map.

import type { PortalMarker } from '../core/code/portal_marker';

interface PortalNames {
  (): void;
  NAME_WIDTH: number;
  NAME_HEIGHT: number;
  labelLayers: Record<string, L.Marker>;
  labelLayerGroup: L.LayerGroup | null;
  timer?: ReturnType<typeof setTimeout>;
  setupCSS(): void;
  removeLabel(guid: string): void;
  addLabel(guid: string, latLng: L.LatLngExpression): void;
  clearAllPortalLabels(): void;
  updatePortalLabels(): void;
  delayedUpdatePortalLabels(wait: number): void;
}

declare global {
  interface IITCPlugins {
    portalNames: PortalNames;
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
window.plugin.portalNames = function () {} as PortalNames;

window.plugin.portalNames.NAME_WIDTH = 80;
window.plugin.portalNames.NAME_HEIGHT = 23;

window.plugin.portalNames.labelLayers = {};
window.plugin.portalNames.labelLayerGroup = null;

window.plugin.portalNames.setupCSS = function () {
  const style = document.createElement('style');
  style.type = 'text/css';
  style.textContent =
    '' +
    '.plugin-portal-names{' +
    'color:#FFFFBB;' +
    'font-size:11px;line-height:12px;' +
    'text-align:center;padding: 2px;' + // padding needed so shadow doesn't clip
    'overflow:hidden;' +
    // could try this if one-line names are used
    //    +'white-space: nowrap;text-overflow:ellipsis;'

    // webkit-only multiline ellipsis
    'display: -webkit-box;' +
    '-webkit-line-clamp: 2;' +
    '-webkit-box-orient: vertical;' +
    'text-shadow: 0 0 1px black, 0 0 1em black, 0 0 0.2em black;' +
    'pointer-events:none;' +
    '}';
  document.head.append(style);
};

window.plugin.portalNames.removeLabel = function (guid) {
  const previousLayer = window.plugin.portalNames.labelLayers[guid];
  if (previousLayer) {
    window.plugin.portalNames.labelLayerGroup!.removeLayer(previousLayer);
    delete window.plugin.portalNames.labelLayers[guid];
  }
};

window.plugin.portalNames.addLabel = function (guid, latLng) {
  const previousLayer = window.plugin.portalNames.labelLayers[guid];
  if (!previousLayer) {
    const d = (window.portals[guid] as PortalMarker).options.data;
    const portalName = d.title;

    const label = new L.Marker(latLng, {
      icon: new L.DivIcon({
        className: 'plugin-portal-names',
        iconAnchor: [window.plugin.portalNames.NAME_WIDTH / 2, 0],
        iconSize: [window.plugin.portalNames.NAME_WIDTH, window.plugin.portalNames.NAME_HEIGHT],
        html: portalName,
      }),
      guid: guid,
      interactive: false,
    } as L.MarkerOptions);
    window.plugin.portalNames.labelLayers[guid] = label;
    label.addTo(window.plugin.portalNames.labelLayerGroup!);
  }
};

window.plugin.portalNames.clearAllPortalLabels = function () {
  for (const guid in window.plugin.portalNames.labelLayers) {
    window.plugin.portalNames.removeLabel(guid);
  }
};

window.plugin.portalNames.updatePortalLabels = function () {
  // as this is called every time layers are toggled, there's no point in doing it when the leyer is off
  if (!window.map.hasLayer(window.plugin.portalNames.labelLayerGroup!)) {
    return;
  }

  const width = window.plugin.portalNames.NAME_WIDTH;
  const height = window.plugin.portalNames.NAME_HEIGHT;

  // the portals added to the map and with a title, and their points
  const guids: string[] = [];
  const xs: number[] = [];
  const ys: number[] = [];
  for (const guid in window.portals) {
    const p = window.portals[guid] as PortalMarker & { _map?: L.Map };
    if (p._map && p.options.data.title) {
      const point = window.map.project(p.getLatLng());
      guids.push(guid);
      xs.push(point.x);
      ys.push(point.y);
    }
  }

  // A portal gets no name when another portal is in the rectangle its name would take, made twice as wide so that
  // the names of two portals do not overlap left or right: from its point, a name's width either way, and a name's
  // height down. The portals are put in a grid of cells that size, so only those in the cells the rectangle touches
  // are tested. (Grouping them in buckets twice as wide, and each in four of them, as before, tested the same pairs
  // and more, with an L.Point, an L.Bounds and string keys for each: with the thousands of portals of a city, a
  // third of a second each time the map moved.)
  const grid = new Map<number, Map<number, number[]>>();
  for (let i = 0; i < guids.length; i++) {
    const cx = Math.floor(xs[i] / width);
    const cy = Math.floor(ys[i] / height);
    let row = grid.get(cy);
    if (!row) grid.set(cy, (row = new Map()));
    const cell = row.get(cx);
    if (cell) cell.push(i);
    else row.set(cx, [i]);
  }

  const wanted = new Set<string>();
  for (let i = 0; i < guids.length; i++) {
    const minX = xs[i] - width;
    const maxX = xs[i] + width;
    const minY = ys[i];
    const maxY = ys[i] + height;
    let covered = false;
    for (let cy = Math.floor(minY / height), lastY = Math.floor(maxY / height); cy <= lastY && !covered; cy++) {
      const row = grid.get(cy);
      if (!row) continue;
      for (let cx = Math.floor(minX / width), lastX = Math.floor(maxX / width); cx <= lastX && !covered; cx++) {
        const cell = row.get(cx);
        if (!cell) continue;
        for (const j of cell) {
          // the bounds contain their edges, as L.Bounds.contains does
          if (j !== i && xs[j] >= minX && xs[j] <= maxX && ys[j] >= minY && ys[j] <= maxY) {
            covered = true;
            break;
          }
        }
      }
    }
    if (!covered) wanted.add(guids[i]);
  }

  // remove any not wanted
  for (const guid in window.plugin.portalNames.labelLayers) {
    if (!wanted.has(guid)) {
      window.plugin.portalNames.removeLabel(guid);
    }
  }

  // and add those we do
  for (const guid of wanted) {
    window.plugin.portalNames.addLabel(guid, window.portals[guid].getLatLng());
  }
};

// ass calculating portal marker visibility can take some time when there's lots of portals shown, we'll do it on
// a short timer. this way it doesn't get repeated so much
window.plugin.portalNames.delayedUpdatePortalLabels = function (wait) {
  if (window.plugin.portalNames.timer === undefined) {
    window.plugin.portalNames.timer = setTimeout(function () {
      window.plugin.portalNames.timer = undefined;
      window.plugin.portalNames.updatePortalLabels();
    }, wait * 1000);
  }
};

const setup = function () {
  window.plugin.portalNames.setupCSS();

  window.plugin.portalNames.labelLayerGroup = new L.LayerGroup();
  window.layerChooser.addOverlay(window.plugin.portalNames.labelLayerGroup, 'Portal Names');

  window.addHook('requestFinished', function () {
    setTimeout(function () {
      window.plugin.portalNames.delayedUpdatePortalLabels(3.0);
    }, 1);
  });
  window.addHook('mapDataRefreshEnd', function () {
    window.plugin.portalNames.delayedUpdatePortalLabels(0.5);
  });
  window.map.on('overlayadd overlayremove', function () {
    setTimeout(function () {
      window.plugin.portalNames.delayedUpdatePortalLabels(1.0);
    }, 1);
  });
  window.map.on('zoomend', window.plugin.portalNames.clearAllPortalLabels);
};
