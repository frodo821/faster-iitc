// @author         jonatkins
// @name           Ingress scoring regions
// @category       Layer
// @version        0.3.5
// @description    Show the regional scoring cells grid on the map

import type { SearchQuery, SearchResult } from '../core/code/search';

/** A cell of the S2 library the plugin includes (plugins/external/s2geometry.js). */
interface S2Cell {
  face: number;
  ij: [number, number];
  level: number;
  /** The face, and the position of the cell along the Hilbert curve as two bits per level. */
  getFaceAndQuads(): [number, number[]];
  getCornerLatLngs(): L.LatLng[];
  getLatLng(): L.LatLng;
  getNeighbors(): S2Cell[];
  toString(): string;
}

interface S2Library {
  S2Cell: {
    FromLatLng(latLng: L.LatLngLiteral, level: number): S2Cell;
    FromFaceIJ(face: number, ij: [number, number], level: number): S2Cell;
    FromFacePosition(face: number, position: number[]): S2Cell;
  };
}

/** L.Geodesic, loaded from core/external: not in the typings of Leaflet. */
interface GeodesicLeaflet {
  geodesicPolyline(latlngs: L.LatLngExpression[], options?: L.PolylineOptions): L.Polyline;
  geodesicPolygon(latlngs: L.LatLngExpression[], options?: L.PolylineOptions): L.Polygon;
}

/**
 * A region name as parseName matches it: the whole name, the face, the first number, the code word, and the last
 * number if given.
 */
type RegionMatch = RegExpMatchArray;

interface Regions {
  (): void;
  setup(): void;
  regionLayer: L.LayerGroup;
  FACE_NAMES: string[];
  CODE_WORDS: string[];
  REGEXP: RegExp;
  regionName(cell: S2Cell): string;
  parseName: (name: string) => RegionMatch | null;
  getCellFromName(name: string): S2Cell | undefined;
  getCellFromMatch(match: RegionMatch): S2Cell | undefined;
  getNameFromLatLng(latLng: L.LatLngLiteral): string;
  search(query: SearchQuery): void;
  getSearchResult(match: RegionMatch): SearchResult | undefined;
  update(): void;
  drawCell(cell: S2Cell, corners: L.LatLng[]): void;
}

declare global {
  interface Window {
    /** S2, which the plugin includes */
    S2: S2Library;
  }
  interface IITCPlugins {
    regions: Regions;
  }
}

const changelog = [
  {
    version: '0.3.5',
    changes: ['Fix region cells near the antimeridian'],
  },
  { version: '0.3.4', changes: ['Refactoring: update Leaflet API usage'] },
  {
    version: '0.3.3',
    changes: ['Refactoring: fix eslint'],
  },
  {
    version: '0.3.2',
    changes: ['Version upgrade due to a change in the wrapper: plugin icons are now vectorized'],
  },
  {
    version: '0.3.1',
    changes: ['fixed region names'],
  },
  {
    version: '0.3.0',
    changes: ['a fix in the hilbercurve calculation', 'fix region-search by enhance the cell-id'],
  },
];

// use own namespace for plugin
window.plugin.regions = function () {} as Regions;

window.plugin.regions.setup = function () {
  '@include_raw:external/s2geometry.js@';

  window.plugin.regions.regionLayer = new L.LayerGroup();

  const style = document.createElement('style');
  style.type = 'text/css';
  style.textContent =
    '.plugin-regions-name {\
             font-size: 14px;\
             font-weight: bold;\
             color: gold;\
             opacity: 0.7;\
             text-align: center;\
             text-shadow: 0 0 1px black, 0 0 1em black, 0 0 0.2em black;\
             pointer-events: none;\
          }';
  document.head.append(style);

  window.layerChooser.addOverlay(window.plugin.regions.regionLayer, 'Score Regions');

  window.map.on('moveend', window.plugin.regions.update);

  window.addHook('search', window.plugin.regions.search);

  window.plugin.regions.update();
};

window.plugin.regions.FACE_NAMES = ['AF', 'AS', 'NR', 'PA', 'AM', 'ST'];
window.plugin.regions.CODE_WORDS = [
  'ALPHA',
  'BRAVO',
  'CHARLIE',
  'DELTA',
  'ECHO',
  'FOXTROT',
  'GOLF',
  'HOTEL',
  'JULIET',
  'KILO',
  'LIMA',
  'MIKE',
  'NOVEMBER',
  'PAPA',
  'ROMEO',
  'SIERRA',
];

// This regexp is quite forgiving. Dashes are allowed between all components, each dash and leading zero is optional.
// All whitespace is removed in onSearch(). If the first or both the first and second component are omitted, they are
// replaced with the current cell's coordinates (=the cell which contains the center point of the map). If the last
// component is omitted, the 4x4 cell group is used.
window.plugin.regions.REGEXP = new RegExp(
  '^(?:(?:(' +
    window.plugin.regions.FACE_NAMES.join('|') +
    ')-?)?((?:1[0-6])|(?:0?[1-9]))-?)?(' +
    window.plugin.regions.CODE_WORDS.join('|') +
    ')(?:-?((?:1[0-5])|(?:0?\\d)))?$',
  'i'
);

window.plugin.regions.regionName = function (cell: S2Cell) {
  // first component of the name is the face
  let name = window.plugin.regions.FACE_NAMES[cell.face];

  if (cell.level >= 4) {
    // next two components are from the most signifitant four bits of the cell I/J
    let regionI = cell.ij[0] >> (cell.level - 4);
    let regionJ = cell.ij[1] >> (cell.level - 4);

    // for Odd faces Nia swaps id & codename
    if (cell.face % 2 === 1) {
      [regionI, regionJ] = [regionJ, regionI];
    }

    name += window.zeroPad(regionI + 1, 2) + '-' + window.plugin.regions.CODE_WORDS[regionJ];
  }

  if (cell.level >= 6) {
    // the final component is based on the hibbert curve for the relevant cell
    const facequads = cell.getFaceAndQuads();
    const number = facequads[1][4] * 4 + facequads[1][5];

    name += '-' + window.zeroPad(number, 2);
  }

  return name;
};

// Parses a region name by REGEXP; omitted face and number are taken from the region at the map center
window.plugin.regions.parseName = (name: string) => {
  const match = name.replace(/\s+/g, '').match(window.plugin.regions.REGEXP);
  if (!match) return null;

  if (!match[1] || !match[2]) {
    const currentCell = window.plugin.regions.getNameFromLatLng(window.map.getCenter());
    if (!match[1]) match[1] = currentCell.slice(0, 2);
    if (!match[2]) match[2] = currentCell.slice(2, 4);
  }
  match[1] = match[1].toUpperCase();
  match[3] = match[3].toUpperCase();
  return match;
};

window.plugin.regions.getCellFromName = function (name: string) {
  const match = window.plugin.regions.parseName(name);
  // without the last number the name is a group of 16 scoring regions; its center would pick one of them arbitrarily
  if (!match || match[4] === undefined) return;
  return window.plugin.regions.getCellFromMatch(match);
};

window.plugin.regions.getCellFromMatch = function (match: RegionMatch) {
  const faceId = window.plugin.regions.FACE_NAMES.indexOf(match[1]);
  let id1 = parseInt(match[2]) - 1;
  let codeWordId = window.plugin.regions.CODE_WORDS.indexOf(match[3]);
  const id2 = match[4] === undefined ? undefined : parseInt(match[4]);

  if (faceId === -1 || id1 < 0 || id1 > 15 || codeWordId === -1 || (id2 as number) < 0 || (id2 as number) > 15) return;

  if (faceId & 1) {
    [id1, codeWordId] = [codeWordId, id1];
  }

  const cell = (window.S2 as S2Library).S2Cell.FromFaceIJ(faceId, [id1, codeWordId], 4);
  if (id2 === undefined) return cell;

  const positions = cell.getFaceAndQuads()[1];
  positions.push(Math.floor(id2 / 4), id2 % 4);
  return (window.S2 as S2Library).S2Cell.FromFacePosition(faceId, positions);
};

window.plugin.regions.getNameFromLatLng = function (latLng: L.LatLngLiteral) {
  return window.plugin.regions.regionName((window.S2 as S2Library).S2Cell.FromLatLng(latLng, 6));
};

window.plugin.regions.search = function (query: SearchQuery) {
  const terms = query.term.split(/[,;]/);
  const matches = terms.map(window.plugin.regions.parseName);
  if (
    !matches.every(function (match) {
      return match !== null;
    })
  )
    return;

  matches.forEach(function (match) {
    const result = window.plugin.regions.getSearchResult(match as RegionMatch);
    if (result) query.addResult(result);
  });
};

window.plugin.regions.getSearchResult = function (match: RegionMatch) {
  const cell = window.plugin.regions.getCellFromMatch(match);
  if (!cell) return;

  const result = {} as SearchResult;

  if (match[4] === undefined) {
    result.description = 'Regional score cells (cluster of 16 cells)';
    result.icon = 'data:image/svg+xml;base64,' + btoa('@include_string:images/icon-cell.svg@'.replace(/orange/, 'gold'));
  } else {
    result.description = 'Regional score cell';
    result.icon = 'data:image/svg+xml;base64,' + btoa('@include_string:images/icon-cell.svg@');
  }

  const corners = cell.getCornerLatLngs();

  result.title = window.plugin.regions.regionName(cell);
  result.layer = (L as unknown as GeodesicLeaflet).geodesicPolygon(corners, { fill: false, color: 'red', interactive: false });
  result.bounds = new L.LatLngBounds(corners as unknown as L.LatLngBoundsLiteral);

  return result;
};

const getCellCorners = (cell: S2Cell) => {
  const centerLng = window.map.getCenter().lng;
  const corners = cell.getCornerLatLngs();
  corners.forEach((ll) => {
    ll.lng += Math.round((centerLng - ll.lng) / 360) * 360;
  });
  return corners;
};

const getCellCenter = (cell: S2Cell) => {
  const centerLng = window.map.getCenter().lng;
  const center = cell.getLatLng();
  center.lng += Math.round((centerLng - center.lng) / 360) * 360;
  return center;
};

window.plugin.regions.update = function () {
  window.plugin.regions.regionLayer.clearLayers();

  drawAllCells();
  drawAllFaces();
};

const drawAllCells = () => {
  const bounds = window.map.getBounds();

  const seenCells: Record<string, boolean> = {};

  const drawCellAndNeighbors = function (cell: S2Cell) {
    const cellStr = cell.toString();

    if (!seenCells[cellStr]) {
      // cell not visited - flag it as visited now
      seenCells[cellStr] = true;

      // is it on the screen?
      const corners = getCellCorners(cell);
      const cellBounds = new L.LatLngBounds(corners as unknown as L.LatLngBoundsLiteral);

      if (cellBounds.intersects(bounds)) {
        // on screen - draw it
        window.plugin.regions.drawCell(cell, corners);

        // and recurse to our neighbors
        const neighbors = cell.getNeighbors();
        for (let i = 0; i < neighbors.length; i++) {
          drawCellAndNeighbors(neighbors[i]);
        }
      }
    }
  };

  // centre cell
  const zoom = window.map.getZoom();
  if (zoom >= 5) {
    const cellSize = zoom >= 7 ? 6 : 4;
    const cell = (window.S2 as S2Library).S2Cell.FromLatLng(window.map.getCenter(), cellSize);

    drawCellAndNeighbors(cell);
  }
};

const drawAllFaces = () => {
  // the six cube side boundaries
  // longitude is fixed, latitude is at (45° + x*90°)
  const lat = 35.264389682754654;
  const lng_step = 90;
  const globalCellOptions = { color: 'red', weight: 7, opacity: 0.5, interactive: false };

  const bounds = window.map.getBounds();
  const lng_start = Math.floor((bounds.getWest() + 45) / lng_step);
  const lng_end = Math.floor((bounds.getEast() + 45) / lng_step);

  for (let f = lng_start; f <= lng_end; f++) {
    const lng = f * lng_step - 45;
    const poly = (L as unknown as GeodesicLeaflet).geodesicPolyline(
      [
        new L.LatLng(lat, lng),
        new L.LatLng(lat, lng + lng_step), // North
        new L.LatLng(-lat, lng + lng_step), // to south
        new L.LatLng(-lat, lng), // south
      ],
      globalCellOptions
    );
    window.plugin.regions.regionLayer.addLayer(poly);
  }
};

window.plugin.regions.drawCell = function (cell: S2Cell, corners: L.LatLng[]) {
  // center point
  let center = getCellCenter(cell);

  // name
  const name = window.plugin.regions.regionName(cell);

  const color = cell.level === 6 ? 'gold' : 'orange';

  // the level 6 cells have noticible errors with non-geodesic lines - and the larger level 4 cells are worse
  // NOTE: we only draw two of the edges. as we draw all cells on screen, the other two edges will either be drawn
  // from the other cell, or be off screen so we don't care
  const region = (L as unknown as GeodesicLeaflet).geodesicPolyline([corners[0], corners[1], corners[2]], {
    fill: false,
    color: color,
    opacity: 0.5,
    weight: 5,
    interactive: false,
  });

  window.plugin.regions.regionLayer.addLayer(region);

  // move the label if we're at a high enough zoom level and it's off screen
  if (window.map.getZoom() >= 9) {
    const namebounds = window.map.getBounds().pad(-0.1); // pad 10% inside the screen bounds
    if (!namebounds.contains(center)) {
      // name is off-screen. pull it in so it's inside the bounds
      const newlat = Math.max(Math.min(center.lat, namebounds.getNorth()), namebounds.getSouth());
      const newlng = Math.max(Math.min(center.lng, namebounds.getEast()), namebounds.getWest());

      const newpos = new L.LatLng(newlat, newlng);

      // ensure the new position is still within the same cell
      const newposcell = (window.S2 as S2Library).S2Cell.FromLatLng(newpos, 6);
      if (newposcell.toString() === cell.toString()) {
        center = newpos;
      }
      // else we leave the name where it was - offscreen
    }
  }

  const marker = new L.Marker(center, {
    icon: new L.DivIcon({
      className: 'plugin-regions-name',
      iconAnchor: [100, 5],
      iconSize: [200, 10],
      html: name,
    }),
  });
  window.plugin.regions.regionLayer.addLayer(marker);
};

const setup = window.plugin.regions.setup;
