// @author         johnd0e
// @name           Gaode (高德地图) / AutoNavi map
// @category       Map Tiles
// @version        0.1.6
// @description    Map layers from AutoNavi / Gaode (高德地图)

interface GaodeOptions extends L.TileLayerOptions {
  /** the address in baseUrl, by index */
  site?: number;
  style?: number;
  type?: string;
  lang?: string;
  scl?: number;
  needFixChinaOffset?: boolean;
  time?: number;
}

type GaodeLayer = L.TileLayer & { options: GaodeOptions };
interface GaodeLayerConstructor {
  new (options: GaodeOptions): GaodeLayer;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- as L.Class.extend
  extend(props: any): GaodeLayerConstructor;
}

// the constructor body of Leaflet classes, which @types/leaflet leaves out
type TileLayerInternals = { initialize(this: L.TileLayer, url: string, options?: L.TileLayerOptions): void };

const changelog = [
  {
    version: '0.1.6',
    changes: ['Report the layer as light or dark for theme switching'],
  },
  { version: '0.1.5', changes: ['Refactoring: update Leaflet API usage'] },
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

// use own namespace for plugin
const mapGaode = {} as { setup(): void };

mapGaode.setup = function () {
  // sample tile: https://webrd01.is.autonavi.com/appmaptile?style=8&x=13720&y=6693&z=14&lang=zh_cn

  const baseUrl = [
    'https://wprd0{s}.is.autonavi.com/appmaptile?style={style}&x={x}&y={y}&z={z}',
    'https://webrd0{s}.is.autonavi.com/appmaptile?style={style}&x={x}&y={y}&z={z}&size=1&scale=1',
    'https://webst0{s}.is.autonavi.com/appmaptile?style={style}&x={x}&y={y}&z={z}', // same as wprd0
  ];

  const GaodeLayer: GaodeLayerConstructor = L.TileLayer.extend({
    options: {
      subdomains: '1234',
      minZoom: 3,
      maxZoom: 20,
      maxNativeZoom: 18,
      // detectRetina: true,
      type: 'roads',
      attribution: '© AutoNavi',
      needFixChinaOffset: true, // depends on fix-china-map-offset plugin
    },
    initialize: function (this: L.TileLayer, options: GaodeOptions) {
      function expand(field: 'lang' | 'scl') {
        return options[field] ? `&${field}=${options[field]}` : '';
      }
      let extra = expand('lang');
      extra += expand('scl');
      const url = baseUrl[options.site || 0] + extra;
      (L.TileLayer.prototype as unknown as TileLayerInternals).initialize.call(this, url, options);
    },
  });

  const trafficUrl = 'https://tm.amap.com/trafficengine/mapabc/traffictile?v=1.0&;t=1&z={z}&y={y}&x={x}&t={time}';
  const AmapTraffic = GaodeLayer.extend({
    getTileUrl: function (this: GaodeLayer, coords: L.Coords) {
      this.options.time = new Date().getTime();
      return L.TileLayer.prototype.getTileUrl.call(this, coords);
    },
    initialize: function (this: L.TileLayer, options: GaodeOptions) {
      (L.TileLayer.prototype as unknown as TileLayerInternals).initialize.call(this, trafficUrl, options);
    },
    minZoom: 6,
    maxNativeZoom: 17,
  });

  function add<T extends L.Layer>(name: string, layer: T, isDark: boolean) {
    window.layerChooser.addBaseLayer(layer, name, { isDark: isDark });
    return layer;
  }

  const Roads = // en, zh_en
    add('Gaode Roads [zh]', new GaodeLayer({ style: 7, maxNativeZoom: 20, lang: 'zh_cn' }), false);

  // add('Gaode Roads',       new GaodeLayer({ style: 7, maxNativeZoom: 20 }));
  // add('Gaode Roads 7',     new GaodeLayer({ style: 7, site: 1 }));
  // add('Gaode Roads 8',     new GaodeLayer({ style: 8, site: 1 }));
  // add('Gaode Roads 8 [zh]',new GaodeLayer({ style: 8, site: 1, lang: 'zh_cn' }));

  add('Gaode Roads + Traffic', new L.LayerGroup([Roads, new AmapTraffic({ opacity: 0.75 })]), false);

  const Satellite = add('Gaode Satellite', new GaodeLayer({ style: 6, type: 'satellite' }), true);

  // new GaodeLayer({ style: 8, type: 'roadnet', opacity: 0.75, lang: 'zh_cn', scl: 2 }), // (512*512 tile, w/o labels)
  // new GaodeLayer({ style: 8, type: 'labels', opacity: 0.75, lang: 'zh_cn', ltype: 4 }) // (feature mask) here: 2: roads, 4: labels)
  add('Gaode Hybrid', new L.LayerGroup([Satellite, new GaodeLayer({ style: 8, type: 'roadnet', opacity: 0.75 })]), true);
};

function setup() {
  mapGaode.setup();
}
