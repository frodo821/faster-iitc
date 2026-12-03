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

  const portalPoints: Record<string, L.Point> = {};

  for (const guid in window.portals) {
    const p = window.portals[guid] as PortalMarker & { _map?: L.Map };
    if (p._map && p.options.data.level !== undefined) {
      // only consider portals added to the map, and that have a level set
      const point = window.map.project(p.getLatLng());
      portalPoints[guid] = point;
    }
  }

  // for efficient testing of intersection, group portals into buckets based on the defined rectangle size
  const buckets: Record<string, Record<string, boolean>> = {};
  for (const guid in portalPoints) {
    const point = portalPoints[guid];

    // Leaflet takes the coordinates as an array too, which its types leave out
    const bucketId = new (L.Point as unknown as new (xy: [number, number]) => L.Point)([
      Math.floor(point.x / (SQUARE_SIZE * 2)),
      Math.floor((point.y / SQUARE_SIZE) * 2),
    ]);
    // the guid is added to four buckets. this way, when testing for overlap we don't need to test
    // all 8 buckets surrounding the one around the particular portal, only the bucket it is in itself
    const bucketIds = [bucketId, bucketId.add([1, 0]), bucketId.add([0, 1]), bucketId.add([1, 1])];
    for (const i in bucketIds) {
      const b = bucketIds[i].toString();
      if (!buckets[b]) buckets[b] = {};
      buckets[b][guid] = true;
    }
  }

  const coveredPortals: Record<string, boolean> = {};

  for (const bucket in buckets) {
    const bucketGuids = buckets[bucket];
    for (const guid in bucketGuids) {
      const point = portalPoints[guid];
      // the bounds used for testing are twice as wide as the rectangle. this is so that there's no left/right
      // overlap between two different portals text
      const southWest = point.subtract([SQUARE_SIZE, SQUARE_SIZE]);
      const northEast = point.add([SQUARE_SIZE, SQUARE_SIZE]);
      const largeBounds = new L.Bounds(southWest, northEast);

      for (const otherGuid in bucketGuids) {
        // do not check portals already marked as covered
        if (guid !== otherGuid && !coveredPortals[otherGuid]) {
          const otherPoint = portalPoints[otherGuid];

          if (largeBounds.contains(otherPoint)) {
            // another portal is within the rectangle - remove if it has not a higher level
            if (window.portals[guid].options.level > window.portals[otherGuid].options.level) continue;
            else coveredPortals[guid] = true;
            break;
          }
        }
      }
    }
  }

  for (const guid in coveredPortals) {
    delete portalPoints[guid];
  }

  // remove any not wanted
  for (const guid in window.plugin.portalLevelNumbers.levelLayers) {
    if (!(guid in portalPoints)) {
      window.plugin.portalLevelNumbers.removeLabel(guid);
    }
  }

  // and add those we do
  for (const guid in portalPoints) {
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
