// @author         johnd0e
// @name           Kartverket.no maps (Norway)
// @category       Map Tiles
// @version        0.3.2
// @description    Add Kartverket.no map layers.

/** A layer of Kartverket.no: `L.TileLayer.Kartverket`. */
interface KartverketLayer extends L.TileLayer {
  baseUrl: string;
  /** old layer names, and the layer of cache.kartverket.no that replaces each */
  mappings: Record<string, string>;
  /** the layers of cache.kartverket.no, and their titles */
  layers: Record<string, string>;
  options: L.TileLayerOptions & { layer?: string };
  _name: string;
}

interface KartverketConstructor {
  new (layer: string, options?: L.TileLayerOptions): KartverketLayer;
  prototype: KartverketLayer;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- as L.Class.extend
  extend(props: any): any;
}

interface KartverketFactory {
  (layer: string, options?: L.TileLayerOptions): KartverketLayer;
  getLayers(): Record<string, string>;
}

declare module 'leaflet' {
  /* eslint-disable no-var, @typescript-eslint/no-namespace -- what the plugin adds to Leaflet */
  namespace TileLayer {
    var Kartverket: KartverketConstructor;
  }
  namespace tileLayer {
    var kartverket: KartverketFactory;
  }
  /* eslint-enable no-var, @typescript-eslint/no-namespace */
}

// the constructor body of Leaflet classes, which @types/leaflet leaves out
type TileLayerInternals = { initialize(this: L.TileLayer, url: string, options?: L.TileLayerOptions): void };

const changelog = [
  {
    version: '0.3.2',
    changes: ['Report the layer as light or dark for theme switching'],
  },
  {
    version: '0.3.1',
    changes: ['Refactoring: fix eslint'],
  },
  {
    version: '0.3.0',
    changes: [
      'Migrated to new WMTS server due to deprecation of Statkart opencache',
      'Version upgrade due to a change in the wrapper: plugin icons are now vectorized',
    ],
  },
  {
    version: '0.2.3',
    changes: ['Version upgrade due to a change in the wrapper: added plugin icon'],
  },
];

// use own namespace for plugin
const mapKartverket = {} as { setup(): void };

mapKartverket.setup = function () {
  L.TileLayer.Kartverket = L.TileLayer.extend({
    baseUrl: 'https://cache.kartverket.no/v1/wmts/1.0.0/' + '{layer}/default/webmercator/{z}/{y}/{x}.png',

    options: {
      maxNativeZoom: 18,
      attribution: '&copy; <a href="http://kartverket.no">Kartverket</a>',
    },

    mappings: {
      bakgrunnskart_forenklet: 'topograatone',
      egk: 'topo', // *1
      europa: 'topo', // *1
      havbunn_grunnkart: 'topo', // *1
      kartdata2: 'topo',
      matrikkel_bakgrunn: 'topo',
      matrikkel_bakgrunn2: 'topo',
      norges_grunnkart: 'topo',
      norges_grunnkart_graatone: 'topograatone',
      norgeskart_bakgrunn: 'topo',
      sjo_hovedkart2: 'topo', // *1
      sjokartraster: 'topo', // *1
      terreng_norgeskart: 'topo',
      toporaster3: 'toporaster',
      topo2: 'topo',
      topo4: 'topo',
      topo2graatone: 'topograatone',
      topo4graatone: 'topograatone',
      // *1 = This layer is not provided on cache.kartverket.no.
    },

    layers: {
      topo: 'Kartverket Topo (farger)',
      topograatone: 'Kartverket Topo (gråtone)',
      toporaster: 'Kartverket Topo (raster)',
    },

    initialize: function (this: KartverketLayer, layer: string, options?: L.TileLayerOptions) {
      if (typeof this.layers[layer] === 'undefined') {
        if (this.mappings[layer]) {
          layer = this.mappings[layer];
        } else {
          throw new Error('Unknown layer "' + layer + '"');
        }
      }

      (L.TileLayer.prototype as unknown as TileLayerInternals).initialize.call(this, this.baseUrl, options);
      this.options.layer = layer;
      this._name = this.layers[layer] || layer;
    },
  }) as unknown as KartverketConstructor;

  L.tileLayer.kartverket = function (layer: string, options?: L.TileLayerOptions) {
    return new L.TileLayer.Kartverket(layer, options);
  } as KartverketFactory;

  L.tileLayer.kartverket.getLayers = function () {
    return L.extend({}, L.TileLayer.Kartverket.prototype.layers);
  };

  let l, layer;
  for (layer in L.tileLayer.kartverket.getLayers()) {
    l = L.tileLayer.kartverket(layer);
    window.layerChooser.addBaseLayer(l, l._name, { isDark: false });
  }
};

function setup() {
  mapKartverket.setup();
}
