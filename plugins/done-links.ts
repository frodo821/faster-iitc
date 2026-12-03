// @author         jonatkins
// @name           Done links
// @category       Draw
// @version        0.1.4
// @description    A companion to the Cross Links plugin. Highlights any links that match existing draw-tools line/polygon edges

import type { LinkLayer } from '../core/code/map_renderer';

/** The geodesic classes of core/external/L.Geodesic.js, which @types/leaflet does not know. */
type GeodesicLeaflet = typeof L & {
  GeodesicPolyline: typeof L.Polyline;
  GeodesicPolygon: typeof L.Polyline;
  geodesicPolyline(latlngs: L.LatLngExpression[], options?: L.PolylineOptions & { guid?: string }): L.Polyline;
};

type DoneLink = L.Polyline & { options: L.PolylineOptions & { guid: string } };

interface DoneLinks {
  (): void;
  disabled?: boolean;
  linkLayer: L.FeatureGroup;
  linkLayerGuids: Record<string, DoneLink>;
  sameLink(a0: L.LatLng, a1: L.LatLng, b0: L.LatLng, b1: L.LatLng): boolean;
  testPolyLine(polyline: L.Polyline, link: LinkLayer, closed?: boolean): boolean;
  onLinkAdded(data: { link: LinkLayer }): void;
  checkAllLinks(): void;
  testLink(link: LinkLayer): void;
  showLink(link: LinkLayer): void;
  onMapDataRefreshEnd(): void;
  testAllLinksAgainstLayer(layer: L.Layer): void;
  testForDeletedLinks(): void;
  createLayer(): void;
}

declare global {
  interface IITCPlugins {
    doneLinks: DoneLinks;
  }
}

const changelog = [
  {
    version: '0.1.4',
    changes: ['Refactoring: fix eslint'],
  },
  {
    version: '0.1.3',
    changes: ['Version upgrade due to a change in the wrapper: plugin icons are now vectorized'],
  },
  {
    version: '0.1.2',
    changes: ['Version upgrade due to a change in the wrapper: added plugin icon'],
  },
];

window.plugin.doneLinks = function () {} as DoneLinks;

window.plugin.doneLinks.sameLink = function (a0, a1, b0, b1) {
  if (a0.equals(b0) && a1.equals(b1)) return true;
  if (a0.equals(b1) && a1.equals(b0)) return true;
  return false;
};

window.plugin.doneLinks.testPolyLine = function (polyline, link, closed) {
  const a = link.getLatLngs() as L.LatLng[];
  const b = polyline.getLatLngs() as L.LatLng[];

  for (let i = 0; i < b.length - 1; ++i) {
    if (window.plugin.doneLinks.sameLink(a[0], a[1], b[i], b[i + 1])) return true;
  }

  if (closed) {
    if (window.plugin.doneLinks.sameLink(a[0], a[1], b[b.length - 1], b[0])) return true;
  }

  return false;
};

window.plugin.doneLinks.onLinkAdded = function (data) {
  if (window.plugin.doneLinks.disabled) return;

  window.plugin.doneLinks.testLink(data.link);
};

window.plugin.doneLinks.checkAllLinks = function () {
  if (window.plugin.doneLinks.disabled) return;

  console.debug('Done-Links: checking all links');
  window.plugin.doneLinks.linkLayer.clearLayers();
  window.plugin.doneLinks.linkLayerGuids = {};

  for (const guid in window.links) {
    window.plugin.doneLinks.testLink(window.links[guid]);
  }
};

window.plugin.doneLinks.testLink = function (link) {
  if (window.plugin.doneLinks.linkLayerGuids[link.options.guid]) return;

  const drawnLayers = (window.plugin.drawTools.drawnItems as unknown as { _layers: Record<string, L.Layer> })._layers;
  for (const i in drawnLayers) {
    // leaflet don't support breaking out of the loop
    const layer = drawnLayers[i];
    if (layer instanceof (L as GeodesicLeaflet).GeodesicPolygon) {
      if (window.plugin.doneLinks.testPolyLine(layer, link, true)) {
        window.plugin.doneLinks.showLink(link);
        break;
      }
    } else if (layer instanceof (L as GeodesicLeaflet).GeodesicPolyline) {
      if (window.plugin.doneLinks.testPolyLine(layer, link)) {
        window.plugin.doneLinks.showLink(link);
        break;
      }
    }
  }
};

window.plugin.doneLinks.showLink = function (link) {
  const poly = (L as GeodesicLeaflet).geodesicPolyline(link.getLatLngs() as L.LatLng[], {
    color: window.COLORS[link.options.team],
    opacity: 0.8,
    weight: 6,
    interactive: false,
    dashArray: '6,12',

    guid: link.options.guid,
  });

  poly.addTo(window.plugin.doneLinks.linkLayer);
  window.plugin.doneLinks.linkLayerGuids[link.options.guid] = poly as DoneLink;
};

window.plugin.doneLinks.onMapDataRefreshEnd = function () {
  if (window.plugin.doneLinks.disabled) return;

  window.plugin.doneLinks.linkLayer.bringToFront();

  window.plugin.doneLinks.testForDeletedLinks();
};

window.plugin.doneLinks.testAllLinksAgainstLayer = function (layer) {
  if (window.plugin.doneLinks.disabled) return;

  for (const guid in window.links) {
    const link: LinkLayer = window.links[guid];
    if (!window.plugin.doneLinks.linkLayerGuids[link.options.guid]) {
      if (layer instanceof (L as GeodesicLeaflet).GeodesicPolygon) {
        if (window.plugin.doneLinks.testPolyLine(layer, link, true)) {
          window.plugin.doneLinks.showLink(link);
        }
      } else if (layer instanceof (L as GeodesicLeaflet).GeodesicPolyline) {
        if (window.plugin.doneLinks.testPolyLine(layer, link)) {
          window.plugin.doneLinks.showLink(link);
        }
      }
    }
  }
};

window.plugin.doneLinks.testForDeletedLinks = function () {
  window.plugin.doneLinks.linkLayer.eachLayer(function (layer) {
    const guid = (layer as DoneLink).options.guid;
    if (!window.links[guid]) {
      console.log('link removed');
      window.plugin.doneLinks.linkLayer.removeLayer(layer);
      delete window.plugin.doneLinks.linkLayerGuids[guid];
    }
  });
};

window.plugin.doneLinks.createLayer = function () {
  window.plugin.doneLinks.linkLayer = new L.FeatureGroup();
  window.plugin.doneLinks.linkLayerGuids = {};
  window.layerChooser.addOverlay(window.plugin.doneLinks.linkLayer, 'Done Links');

  window.map.on('layeradd', function (obj) {
    if (obj.layer === window.plugin.doneLinks.linkLayer) {
      delete window.plugin.doneLinks.disabled;
      window.plugin.doneLinks.checkAllLinks();
    }
  });
  window.map.on('layerremove', function (obj) {
    if (obj.layer === window.plugin.doneLinks.linkLayer) {
      window.plugin.doneLinks.disabled = true;
      window.plugin.doneLinks.linkLayer.clearLayers();
      window.plugin.doneLinks.linkLayerGuids = {};
    }
  });

  // ensure 'disabled' flag is initialised
  if (!window.map.hasLayer(window.plugin.doneLinks.linkLayer)) {
    window.plugin.doneLinks.disabled = true;
  }
};

const setup = function () {
  if (window.plugin.drawTools === undefined) {
    alert("'Done-Links' requires 'draw-tools'");
    return;
  }

  window.plugin.doneLinks.createLayer();

  // events
  window.addHook('pluginDrawTools', function (e: { event: string; layer: L.Layer }) {
    if (e.event === 'layerCreated') {
      // we can just test the new layer in this case
      window.plugin.doneLinks.testAllLinksAgainstLayer(e.layer);
    } else {
      // all other event types - assume anything could have been modified and re-check all links
      window.plugin.doneLinks.checkAllLinks();
    }
  });

  window.addHook('linkAdded', window.plugin.doneLinks.onLinkAdded);
  window.addHook('mapDataRefreshEnd', window.plugin.doneLinks.onMapDataRefreshEnd);
};
