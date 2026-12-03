// @author         boombuler
// @name           Tidy Links
// @category       Draw
// @version        0.6.5
// @description    Calculate how to link the portals to create a reasonably tidy set of links/fields. Enable from the layer chooser. (former `Max Links`)

import type { PortalMarker } from '../core/code/portal_marker';

/** plugins/external/delaunay.js: the triangles, as the indices of their corners, three by three. */
interface DelaunayLib {
  triangulate(vertices: [number, number][], key?: number): number[];
}

// the library the build includes in loadDelaunay declares it there
declare const Delaunay: DelaunayLib;

// a portal marker, with its position on the map in pixels
type LocatedPortal = PortalMarker & { _point: L.Point };

type LocationFilter = (portal: PortalMarker) => boolean;

interface TidyLinks {
  MAX_PORTALS_TO_LINK: number;
  STROKE_STYLE: L.PolylineOptions;
  Delaunay: DelaunayLib;
  layer: L.LayerGroup & { getCenter(): L.LatLng };
  getLocations(limit?: number): PortalMarker[][];
  draw(locations: PortalMarker[], layer: L.LayerGroup): void;
  setOverflow(isOveflowed: boolean): void;
  update(): void;
}

declare global {
  interface Window {
    Delaunay?: DelaunayLib;
  }
  interface IITCPlugins {
    tidyLinks: TidyLinks;
  }
}

const changelog = [
  {
    version: '0.6.5',
    changes: ['Refactoring: remove an unused constant'],
  },
  { version: '0.6.4', changes: ['Fix missing library object reference'] },
  {
    version: '0.6.3',
    changes: ['Refactoring: fix eslint'],
  },
  {
    version: '0.6.2',
    changes: ['Version upgrade due to a change in the wrapper: plugin icons are now vectorized'],
  },
  {
    version: '0.6.1',
    changes: ['Version upgrade due to a change in the wrapper: added plugin icon'],
  },
];

// use own namespace for plugin
const tidyLinks = {} as TidyLinks;
window.plugin.tidyLinks = tidyLinks;

tidyLinks.MAX_PORTALS_TO_LINK = 200; // N.B.: this limit is not about performance

// https://leafletjs.com/reference-1.4.0.html#polyline-stroke
tidyLinks.STROKE_STYLE = {
  color: 'red',
  opacity: 1,
  weight: 1.5,
  dashArray: '6,4',
  interactive: false,
};

let map: L.Map;

tidyLinks.getLocations = function (limit) {
  let filters: LocationFilter[] | undefined =
    window.plugin.drawTools && window.plugin.drawTools.getLocationFilters && window.plugin.drawTools.getLocationFilters();
  // fallback to map bounds if no drawn polygon (or no drawtools)
  if (!filters || !filters.length) {
    const bounds = map.getBounds();
    filters = [
      function (p) {
        return bounds.contains(p.getLatLng());
      },
    ];
  }

  const locationsArray: PortalMarker[][] = [];
  let counter = 0;
  filters.forEach(function (filter) {
    const points: PortalMarker[] = [];
    for (const guid in window.portals) {
      if (limit) {
        counter++;
        if (counter > limit) {
          return;
        }
      }
      const location: PortalMarker = window.portals[guid];
      if (filter(location)) {
        points.push(location);
      }
    }
    if (!points.length) return;
    locationsArray.push(points);
  });
  return locationsArray;
};

tidyLinks.draw = function (locations, layer) {
  const triangles = tidyLinks.Delaunay.triangulate(
    locations.map(function (location) {
      return [(location as LocatedPortal)._point.x, (location as LocatedPortal)._point.y];
    })
  );

  const drawnLinks: Record<number, Record<number, boolean>> = {};

  // draw a link, but only if it hasn't already been drawn
  function drawLink(a: number, b: number) {
    // order the points, so a pair of coordinates in any order is handled in one direction only
    if (a > b) {
      b = [a, (a = b)][0]; // swap
    }

    if (!(a in drawnLinks)) {
      // no lines from a to anywhere yet
      drawnLinks[a] = {};
    }

    if (!(b in drawnLinks[a])) {
      // no line from a to b yet
      drawnLinks[a][b] = true;
      const aLL = locations[a].getLatLng();
      const bLL = locations[b].getLatLng();
      L.polyline([aLL, bLL], tidyLinks.STROKE_STYLE).addTo(layer);
    }
  }
  for (let i = 0; i < triangles.length;) {
    const a = triangles[i++],
      b = triangles[i++],
      c = triangles[i++];
    drawLink(a, b);
    drawLink(b, c);
    drawLink(c, a);
  }
};

tidyLinks.setOverflow = function (isOveflowed) {
  tidyLinks.layer[isOveflowed ? 'openTooltip' : 'closeTooltip']();
};

tidyLinks.update = function () {
  const locationsArray = tidyLinks.getLocations();
  if (locationsArray.length) {
    tidyLinks.layer.clearLayers();
    locationsArray.forEach(function (locations) {
      tidyLinks.draw(locations, tidyLinks.layer);
    });
  }
  tidyLinks.setOverflow(!locationsArray.length);
};

function setup() {
  tidyLinks.Delaunay = loadDelaunay();

  map = window.map;
  tidyLinks.layer = new L.LayerGroup([])
    .on('add', function () {
      tidyLinks.update();
      window.addHook('mapDataRefreshEnd', tidyLinks.update);
      if (window.plugin.drawTools && window.plugin.drawTools.filterEvents) {
        window.plugin.drawTools.filterEvents.on('changed', tidyLinks.update);
      }
    })
    .on('remove', function () {
      window.removeHook('mapDataRefreshEnd', tidyLinks.update);
      if (window.plugin.drawTools && window.plugin.drawTools.filterEvents) {
        window.plugin.drawTools.filterEvents.off('changed', tidyLinks.update);
      }
    })
    .bindTooltip('Tidy Links: too many portals!', {
      className: 'tidy-links-error',
      direction: 'center',
    }) as TidyLinks['layer'];
  tidyLinks.layer.getCenter = function () {
    // for tooltip position
    return map.getCenter();
  };

  window.layerChooser.addOverlay(tidyLinks.layer, 'Tidy Links', { default: false });

  const style = document.createElement('style');
  style.textContent =
    '\
    .tidy-links-error {\
      color: #F88;\
      font-size: 20px;\
      font-weight: bold;\
      text-align: center;\
      text-shadow: -1px -1px #000, 1px -1px #000, -1px 1px #000, 1px 1px #000;\
      background-color: rgba(0,0,0,0.6);\
      width: 300px;\
      border: none;\
    }\
  ';
  document.head.append(style);
}

function loadDelaunay() {
  try {
    // https://github.com/ironwallaby/delaunay
    // eslint-disable-next-line
    '@include_raw:external/delaunay.js@';

    if (typeof window.Delaunay === 'undefined') {
      window.Delaunay = Delaunay;
    }

    return window.Delaunay;
  } catch (e) {
    console.error('delaunay.js loading failed');
    throw e;
  }
}
