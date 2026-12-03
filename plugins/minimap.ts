// @author         johnd0e
// @name           Mini map
// @category       Controls
// @version        0.4.6
// @description    Show a mini map on the corner of the map.

import type { LayerChooser, LayerInfo } from '../core/code/layerchooser';

/** `L.Control.MiniMap` of plugins/external/Control.MiniMap.js. */
interface MiniMapControl extends L.Control {
  changeLayer(layer: L.Layer): void;
}

interface MiniMapOptions extends L.ControlOptions {
  toggleDisplay: boolean;
  mapOptions: L.MapOptions;
  [option: string]: unknown;
}

/** What the clone of a base layer may meet of the layer classes other plugins add to Leaflet. */
interface CloneLeaflet {
  BingLayer?: new (...args: never[]) => L.TileLayer;
  bingLayer(options: L.TileLayerOptions): L.TileLayer;
  Yandex?: new (type: string, options: L.LayerOptions) => L.Layer;
  control: { minimap(layer: L.Layer, options: MiniMapOptions): MiniMapControl };
}

// the fields of the base layers a clone copies
interface LayerInternals {
  options: L.LayerOptions;
  _type: string;
  _url: string;
  _subLayers: Record<string, unknown>;
  whenReady(callback: () => void): void;
}

/** The base layer of the mini map for a base layer of the map, by name: a name of another layer, or a layer. */
type LayerMapping = string | L.Layer;

/** A base layer, as the layer chooser keeps it and as `baselayerchange` gives it. */
type NamedLayer = Pick<LayerInfo, 'name' | 'layer'>;

interface MiniMap {
  options: MiniMapOptions;
  clonebasemap: boolean;
  layers: Record<string, LayerMapping>;
  control: MiniMapControl;
}

declare global {
  interface IITCPlugins {
    miniMap: MiniMap;
  }
}

const changelog = [
  {
    version: '0.4.6',
    changes: ['Refactoring: use IITC.utils API instead of legacy globals'],
  },
  { version: '0.4.5', changes: ['Refactoring: update Leaflet API usage'] },
  {
    version: '0.4.4',
    changes: ['Refactoring: fix eslint'],
  },
  {
    version: '0.4.3',
    changes: ['Version upgrade due to a change in the wrapper: plugin icons are now vectorized'],
  },
  {
    version: '0.4.2',
    changes: ['Version upgrade due to a change in the wrapper: added plugin icon'],
  },
];

// use own namespace for plugin
const miniMap = {} as MiniMap;
window.plugin.miniMap = miniMap;

miniMap.options = {
  toggleDisplay: true,
  mapOptions: {},
  // more: https://github.com/Norkart/Leaflet-MiniMap#available-options
};

// by default minimap follows main map baselayer changes
miniMap.clonebasemap = true;

// it's possible to set special mappings for particular layers
// 'map':'minimap'
miniMap.layers = {
  // 'CartoDB Dark Matter': 'Google Default Ingress Map',
  // 'Google Default Ingress Map': 'Google Default Ingress Map',

  // 'CartoDB Positron': '', // any false value means reference to 'default'

  default: 'Google Roads', // used also as fallback when some basemap layer is unknown or unsupported
};
// it's also possible to directly set any L.Layer instance:
// plugin.miniMap.layers.default = L.gridLayer.googleMutant({type:'roadmap', maxZoom: 21});

function clone(layer: L.Layer): L.Layer | undefined {
  // N.B.: vector layers (CircleMarker, Polyline etc) may contain nested objects in options (such as Renderer)
  //       so we may need to add options cloning in order to support them
  const options = (layer as unknown as LayerInternals).options;
  if ((L as unknown as CloneLeaflet).BingLayer && layer instanceof (L as unknown as CloneLeaflet).BingLayer!) {
    return (L as unknown as CloneLeaflet).bingLayer(options);
  } else if ((L as unknown as CloneLeaflet).Yandex && layer instanceof (L as unknown as CloneLeaflet).Yandex!) {
    return new (L as unknown as CloneLeaflet).Yandex!((layer as unknown as LayerInternals)._type, options);
  } else if (layer instanceof L.TileLayer) {
    return L.tileLayer((layer as unknown as LayerInternals)._url, options);
  } else if (L.GridLayer.GoogleMutant && layer instanceof L.GridLayer.GoogleMutant) {
    const gm = new L.GridLayer.GoogleMutant(options);
    (layer as unknown as LayerInternals).whenReady(function () {
      for (const name in (layer as unknown as LayerInternals)._subLayers) {
        gm.addGoogleLayer(name);
      }
    });
    return gm;
  } else if (layer instanceof L.LayerGroup) {
    const layers = layer.getLayers();
    if (layers.length === 0) {
      return;
    }
    if (layers.length === 1) {
      return clone(layers[0]);
    } // unwrap layerGroup if it contains only 1 layer (e.g. Bing)
    const group = new L.LayerGroup();
    for (const l in layers) {
      const cloned = clone(layers[l]);
      if (!cloned) {
        return;
      }
      group.addLayer(cloned);
    }
    return group;
  }
}

let map: L.Map, layerChooser: LayerChooser;

function getMapping(name: string) {
  if (name in miniMap.layers) {
    return miniMap.layers[name] || miniMap.layers.default;
  }
}

const cache: Record<string, L.Layer | undefined> = {};
function getLayer(e: NamedLayer | { name: string; layer?: undefined }): L.Layer | undefined {
  const mapped = getMapping(e.name) || (!miniMap.clonebasemap && miniMap.layers.default);
  if (mapped) {
    if (mapped instanceof L.Layer) {
      return mapped;
    } // no need to cache
    e = { name: mapped };
  }
  let layer = cache[e.name];
  if (!layer) {
    if (mapped) {
      const found = layerChooser._layers.find(function (el) {
        return el.name === mapped;
      });
      if (!found) {
        return;
      }
      e = found;
    }
    layer = clone(e.layer!);
    cache[e.name] = layer;
  }
  return layer;
}

function getLayerSafe(e: NamedLayer) {
  return getLayer(e) || getLayer({ name: 'default' }) || getLayer(layerChooser._layers[0]);
}

function setup() {
  loadLeafletMiniMap();

  map = window.map;
  layerChooser = window.layerChooser;

  // mobile mode  - bottom-right (default)
  // desktop mode - bottom-left, so it doesn't clash with the sidebar
  if (!IITC.utils.isSmartphone()) {
    miniMap.options.position = miniMap.options.position || 'bottomleft';
  }

  miniMap.layers.default = miniMap.layers.default || 'unset';

  const baseLayer = layerChooser._layers.find(function (el) {
    return !el.overlay && map.hasLayer(el.layer);
  });
  let current = baseLayer ? getLayerSafe(baseLayer) : new L.LayerGroup();
  miniMap.control = (L as unknown as CloneLeaflet).control.minimap(current!, miniMap.options).addTo(map);

  map.on('baselayerchange', function (e: L.LayersControlEvent) {
    if (!map.hasLayer(e.layer)) {
      return;
    } // event may come not from main map (todo: debug)
    const layer = getLayerSafe(e);
    if (layer && layer !== current) {
      miniMap.control.changeLayer(layer);
      current = layer;
    }
  });

  if (!miniMap.options.mapOptions.attributionControl) {
    // hide attribution
    const style = document.createElement('style');
    style.textContent =
      'div.leaflet-control-minimap div.leaflet-bottom,' + // google
      // + 'div.leaflet-control-minimap div.gm-style .gmnoprint,'       // google (old)
      // + 'div.leaflet-control-minimap div.gm-style img,'
      'div.leaflet-control-minimap ymaps[class$="-copyrights-pane"],' + // yandex
      'div.leaflet-control-minimap ymaps iframe' +
      '  { display: none }';
    document.head.append(style);
  }
}

function loadLeafletMiniMap() {
  try {
    // https://github.com/Norkart/Leaflet-MiniMap
    // eslint-disable-next-line
    '@include_raw:external/Control.MiniMap.js@';
    const style = document.createElement('style');
    style.textContent = '@include_css:external/Control.MiniMap.css@';
    document.head.append(style);
  } catch (e) {
    console.error('Control.MiniMap.js loading failed');
    throw e;
  }
}
