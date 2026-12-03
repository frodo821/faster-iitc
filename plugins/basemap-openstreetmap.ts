// @author         jonatkins
// @name           OpenStreetMap.org map
// @category       Map Tiles
// @version        0.1.7
// @description    Add the native OpenStreetMap.org map tiles as an optional layer.

interface MapOpenStreetMap {
  /** the layers to add, on setup */
  LAYERS: Array<{ name: string; url: string; options: L.TileLayerOptions }>;
}

declare global {
  interface IITCPlugins {
    mapOpenStreetMap: MapOpenStreetMap;
  }
}

const changelog = [
  {
    version: '0.1.7',
    changes: ['Report the layer as light or dark for theme switching'],
  },
  {
    version: '0.1.6',
    changes: ['Refactoring: fix eslint'],
  },
  {
    version: '0.1.5',
    changes: ['Version upgrade due to a change in the wrapper: plugin icons are now vectorized'],
  },
  {
    version: '0.1.4',
    changes: ['Version upgrade due to a change in the wrapper: added plugin icon'],
  },
  {
    version: '0.1.3',
    changes: ['Update OSM tile provider', 'Add CyclOSM tiles', 'Expose config'],
  },
];

// use own namespace for plugin
const mapOpenStreetMap = {} as MapOpenStreetMap;
window.plugin.mapOpenStreetMap = mapOpenStreetMap;

// https://wiki.openstreetmap.org/wiki/Raster_tile_providers

// Common options
const osmOpt = {
  attribution: 'Map data © OpenStreetMap contributors',
  maxNativeZoom: 18,
  maxZoom: 21,
};

mapOpenStreetMap.LAYERS = [
  {
    name: 'OpenStreetMap',
    url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    options: Object.assign({}, osmOpt),
  },
  {
    name: 'Humanitarian',
    url: 'https://{s}.tile.openstreetmap.fr/hot/{z}/{x}/{y}.png',
    options: Object.assign({}, osmOpt),
  },
  {
    name: 'CyclOSM',
    url: 'https://{s}.tile-cyclosm.openstreetmap.fr/cyclosm/{z}/{x}/{y}.png',
    options: Object.assign({}, osmOpt),
  },
];

function setup() {
  // OpenStreetMap tiles - we shouldn't use these by default - https://wiki.openstreetmap.org/wiki/Tile_usage_policy
  // "Heavy use (e.g. distributing an app that uses tiles from openstreetmap.org) is forbidden without prior permission from the System Administrators"

  for (const entry of mapOpenStreetMap.LAYERS) {
    const layer = new L.TileLayer(entry.url, entry.options);
    window.layerChooser.addBaseLayer(layer, entry.name, { isDark: false });
  }
}
