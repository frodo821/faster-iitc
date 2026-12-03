// @author         johnd0e
// @name           Yandex maps
// @category       Map Tiles
// @version        0.3.5
// @description    Add Yandex.com (Russian/Русский) map layers

/** The options of a layer of the Yandex plugin (plugins/external/Yandex.js) that this plugin sets. */
interface YandexOptions extends L.LayerOptions {
  type: string;
  isDark: boolean;
  /** the parameters of the API script, which loads with the first layer */
  apiParams?: Record<string, string>;
}

declare module 'leaflet' {
  /** the factory of the Yandex layers, which the included plugin adds */
  function yandex(options: YandexOptions): L.Layer;
}

const changelog = [
  {
    version: '0.3.5',
    changes: ['Report the layer as light or dark for theme switching'],
  },
  {
    version: '0.3.4',
    changes: ['Refactoring: fix eslint'],
  },
  {
    version: '0.3.3',
    changes: ['Version upgrade due to a change in the wrapper: plugin icons are now vectorized'],
  },
  {
    version: '0.3.2',
    changes: ['Version upgrade due to a change in the wrapper: added plugin icon'],
  },
];

// use own namespace for plugin
const mapYandex = {} as { types: Record<string, YandexOptions> };

mapYandex.types = {
  map: {
    type: 'map',
    isDark: false,
  },
  satellite: {
    type: 'satellite',
    isDark: true,
  },
  hybrid: {
    type: 'hybrid',
    isDark: true,
  },
};

function setup() {
  IITC.options.extend('api-keys', 'basemap-yandex', {
    title: 'Yandex Maps',
    namespace: 'api-keys',
    blocks: [
      {
        type: 'string',
        key: 'yandex',
        title: 'API key',
        description:
          'For the Yandex layers, a key of the JavaScript API. The layers load without it, though the terms of Yandex ask for one. A new key applies after IITC reloads',
      },
      { type: 'link', title: 'Get a key', url: 'https://developer.tech.yandex.ru/services' },
    ],
  });
  setupYandexLeaflet();

  // the API script loads once, with the parameters of the first layer: the key of the user when there is one,
  // as the API loads without a key too
  const apikey = (IITC.options.get('api-keys.yandex') as string).trim();
  const apiParams: Record<string, string> = apikey ? { apikey } : {};
  for (const name in mapYandex.types) {
    const options = L.extend({ apiParams }, mapYandex.types[name]);
    window.layerChooser.addBaseLayer(L.yandex(options), 'Yandex ' + name, { isDark: options.isDark });
  }
}

function setupYandexLeaflet() {
  try {
    // https://github.com/shramov/leaflet-plugins/blob/master/layer/tile/Yandex.js
    '@include_raw:external/Yandex.js@'; // eslint-disable-line

    '@include_raw:external/Yandex.addon.LoadApi.js@'; // eslint-disable-line
  } catch (e) {
    console.error('Yandex.js loading failed');
    throw e;
  }
}
