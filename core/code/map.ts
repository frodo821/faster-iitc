import type { LayerChooser } from './layerchooser';

/** The options IITC.map.setup creates the map with; app.ts and boot plugins extend them. */
type MapSetupOptions = L.MapOptions;

interface TooltipAnchors {
  readonly pinHead: readonly [number, number];
  readonly pinTip: readonly [number, number];
}

declare global {
  interface Window {
    /** set by a plugin or user script to draw vectors on SVG instead of a canvas */
    PREFER_CANVAS?: boolean;
  }
  interface Window {
    /** set by a plugin or user script to change how far beyond the view vectors are drawn */
    RENDERER_PADDING?: number;
  }
  interface IITCMap {
    layerOffWarningTemplate: string;
    osmAttributionTemplate: string;
    tooltipAnchors: TooltipAnchors;
    options: MapSetupOptions;
    setup(): void;
    initialize(): void;
  }
  interface Window {
    /** the Leaflet map, from IITC.map.setup on */
    map: L.Map;
    /** the layer chooser of the map, from IITC.map.setup on */
    layerChooser: LayerChooser;
    // legacy aliases of IITC.map
    setupMap: IITCMap['setup'];
    mapOptions: IITCMap['options'];
    mapDataRequest: IITCMap['request'];
  }
}

// the S2 projection and CRS core adds to Leaflet, with the radius of the earth of the game
type SphericalMercatorProjection = L.Projection & { R: number; MAX_LATITUDE: number; S2: SphericalMercatorProjection };

declare module 'leaflet' {
  /* eslint-disable no-var, @typescript-eslint/no-namespace -- what core and its libraries add to Leaflet */
  namespace CRS {
    var S2: L.CRS;
  }
  namespace GridLayer {
    var GoogleMutant: GoogleMutantConstructor;
  }
  /* eslint-enable no-var, @typescript-eslint/no-namespace */
}

// the CRS Leaflet calculates distances on the earth with
type EarthCRS = L.CRS & { R: number };

/** A base layer of Google Maps, by the GoogleMutant plugin (core/external). */
interface GoogleMutant extends L.GridLayer {
  addGoogleLayer(name: string): void;
}

// what core replaces of its prototype, and the fields those read
interface GoogleMutantPrototype {
  _setupAttribution(this: GoogleMutantInternals, ev: { positions: Map<unknown, Element> }): void;
  onRemove(this: GoogleMutantInternals, map: L.Map): void;
}
interface GoogleMutantInternals {
  _map: L.Map | undefined;
  _attributionText?: string;
}

interface GoogleMutantConstructor {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- the options of the Google map, and of the layer
  new (options: Record<string, any>): GoogleMutant;
  prototype: GoogleMutantPrototype;
}

// the Google Maps API the GoogleMutant plugin loads
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- an API of Google, not typed here
declare const google: any;

// the internals of Leaflet the setup reaches
type MapInternals = L.Map & { _controlCorners: Record<string, HTMLElement> };
type MarkerInternals = L.Marker & { _icon?: HTMLElement; _shadow?: HTMLElement; _setPos(pos: L.Point): void };

/** A map position: center and zoom. */
interface Position {
  center: [number, number];
  zoom: number;
}

/**
 * Namespace for the Leaflet map: setup, map options and the live map data request instance.
 *
 * @memberof IITC
 * @namespace map
 */
IITC.map = {} as IITCMap;

/**
 * Default map layer
 *  used when no or an invalid base layer is stored in settings
 */
const DEFAULT_MAP = 'Google Default Ingress Map';

/**
 * Warning shown in the portal details panel when some standard layers are turned off
 * @type {String}
 * @memberof IITC.map
 */
IITC.map.layerOffWarningTemplate =
  '<div class="layer_off_warning">' +
  '<p><b>Warning</b>: some of the standard layers are turned off. Some portals/links/fields will not be visible.</p>' +
  '<a id="enable_standard_layers">Enable standard layers</a>' +
  '</div>';

/**
 * Attribution string for the OpenStreetMap/CartoDB base layers
 * @type {String}
 * @memberof IITC.map
 */
IITC.map.osmAttributionTemplate =
  '&copy; <a href="http://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors, &copy; <a href="http://cartodb.com/attributions">CartoDB</a>';

/**
 * Values for the `tooltipAnchor` option of a marker pin about 25×41 px anchored at its tip, as
 * `L.Icon.Default` and `L.DivIcon.ColoredSvg`: `pinHead` puts the tooltip beside the head of the pin,
 * `pinTip` beside the place the pin points at
 *
 * @type {{pinHead: number[], pinTip: number[]}}
 * @memberof IITC.map
 *
 * @example
 * new L.Icon({ iconUrl, iconSize: [25, 41], iconAnchor: [12, 41], tooltipAnchor: IITC.map.tooltipAnchors.pinTip });
 */
IITC.map.tooltipAnchors = Object.freeze({
  pinHead: Object.freeze([16, -28] as [number, number]),
  pinTip: Object.freeze([4, 0] as [number, number]),
});

function setupCRS() {
  // use the earth radius value from s2 geometry library
  // https://github.com/google/s2-geometry-library-java/blob/c28f287b996c0cedc5516a0426fbd49f6c9611ec/src/com/google/common/geometry/S2LatLng.java#L31
  const EARTH_RADIUS_METERS = 6367000.0;
  // distance calculations with that constant are a little closer to values observable in Ingress client.
  // difference is:
  // - ~0.06% when using LatLng.distanceTo() (R is 6371 vs 6367)
  // - ~0.17% when using Map.distance() / CRS.destance() (R is 6378.137 vs 6367)
  // (Yes, Leaflet is not consistent here, e.g. see https://github.com/Leaflet/Leaflet/pull/6928)

  // this affects LatLng.distanceTo(), which is currently used in most iitc plugins
  (L.CRS.Earth as EarthCRS).R = EARTH_RADIUS_METERS;

  // this affects Map.distance(), which is known to be used in draw-tools
  const SphericalMercator = L.Projection.SphericalMercator as SphericalMercatorProjection;
  SphericalMercator.S2 = L.extend({}, SphericalMercator, {
    R: EARTH_RADIUS_METERS,
    bounds: (function () {
      const d = EARTH_RADIUS_METERS * Math.PI;
      return L.bounds([-d, -d], [d, d]);
    })(),
  });

  L.CRS.S2 = L.extend({}, L.CRS.Earth, {
    code: 'Ingress',
    projection: SphericalMercator.S2,
    transformation: (function () {
      const scale = 0.5 / (Math.PI * SphericalMercator.S2.R);
      return L.transformation(scale, 0.5, -scale, 0.5);
    })(),
  });
}

/**
 * Normalizes latitude, longitude, and zoom values. Ensures that the values are valid numbers, providing
 * defaults if necessary.
 *
 * @function normLL
 * @param {number|string} lat - Latitude value or string that can be converted to a number.
 * @param {number|string} lng - Longitude value or string that can be converted to a number.
 * @param {number|string} zoom - Zoom level value or string that can be converted to a number.
 * @returns {Object} An object containing normalized center (latitude and longitude) and zoom level.
 */
function normLL(lat: number | string, lng: number | string, zoom?: number | string | null): Position {
  return {
    // as given: parseFloat and parseInt take numbers too, and give NaN for nothing
    center: [parseFloat(lat as string) || 0, parseFloat(lng as string) || 0],
    zoom: parseInt(zoom as string) || window.DEFAULT_ZOOM,
  };
}

/**
 * Retrieves the last known map position from the URL parameters or cookies.
 * Prioritizes URL parameters over cookies. Extracts and normalizes the latitude, longitude, and zoom level.
 *
 * @function getPosition
 * @returns {Object} An object containing the map's position and zoom level, or undefined if not found.
 */
function getPosition(): Position | undefined {
  const url = window.getURLParam;

  const zoom = url('z');
  const latE6 = url('latE6');
  const lngE6 = url('lngE6');
  if (latE6 && lngE6) {
    log.debug('mappos: reading email URL params');
    return normLL(parseInt(latE6) / 1e6, parseInt(lngE6) / 1e6, zoom);
  }

  const llParam = url('ll') || url('pll');
  if (llParam) {
    log.debug('mappos: reading stock Intel URL params');
    const ll = llParam.split(',');
    return normLL(ll[0], ll[1], zoom);
  }

  const lat = window.readCookie('ingress.intelmap.lat');
  const lng = window.readCookie('ingress.intelmap.lng');
  if (lat && lng) {
    log.debug('mappos: reading cookies');
    return normLL(lat, lng, window.readCookie('ingress.intelmap.zoom'));
  }
}

// key of the CARTO basemaps that IITC comes with; a key of the user's own on the API keys page replaces it
const CARTO_API_KEY = 'cb1_2d98_1_8c4c1ddaeb0a769373718043';

/**
 * Creates the CARTO layers and declares their key on the API keys page; a change of the key reloads their tiles
 *
 * @memberof IITC.map
 * @inner
 * @private
 * @returns {Object.<String, L.TileLayer>} The layers by name
 */
function createCartoLayers() {
  const layers: Record<string, L.TileLayer> = {};
  const url = () => {
    const key = IITC.options.get('api-keys.carto').trim() || CARTO_API_KEY;
    return `https://{s}.basemaps.cartocdn.com/{theme}/{z}/{x}/{y}.png?key=${encodeURIComponent(key)}`;
  };

  IITC.options.extend('api-keys', 'carto', {
    title: 'CARTO',
    namespace: 'api-keys',
    blocks: [
      {
        type: 'string',
        key: 'carto',
        title: 'API key',
        description: 'For the CartoDB layers. Empty uses the key IITC comes with',
        onChange: () => Object.values(layers).forEach((layer) => layer.setUrl(url())),
      },
      { type: 'link', title: 'Get a key', url: 'https://carto.com/basemaps/apikey/' },
    ],
  });

  const attribution = IITC.map.osmAttributionTemplate;
  // `theme` fills the url template; `isDark` is read by the layer chooser
  layers['CartoDB Dark Matter'] = L.tileLayer(url(), { attribution, theme: 'dark_all', isDark: true } as L.TileLayerOptions);
  layers['CartoDB Positron'] = L.tileLayer(url(), { attribution, theme: 'light_all', isDark: false } as L.TileLayerOptions);
  return layers;
}

/**
 * Initializes and returns a collection of default basemap layers. The function creates a set of base layers
 * including CartoDB (both dark and light themes), and various Google Maps layers (Default Ingress Map, Roads,
 * Roads with Traffic, Satellite, Hybrid, and Terrain).
 *
 * @returns {Object.<String, Object>} An object containing different basemap layers ready to be added to a map. Each property of the
 *                   object is a named map layer, with its value being the corresponding Leaflet tile layer object.
 */
function createDefaultBaseMapLayers() {
  const baseLayers: Record<string, L.Layer> = {};

  /*
  // OpenStreetMap attribution - required by several of the layers
  osmAttribution = 'Map data © OpenStreetMap contributors';

  // MapQuest - http://developer.mapquest.com/web/products/open/map
  // now requires an API key
  var mqSubdomains = [ 'otile1', 'otile2', 'otile3', 'otile4' ];
  var mqTileUrlPrefix = window.location.protocol !== 'https:' ? 'http://{s}.mqcdn.com' : 'https://{s}-s.mqcdn.com';
  var mqMapOpt = {attribution: osmAttribution+', Tiles Courtesy of MapQuest', maxNativeZoom: 18, maxZoom: 21, subdomains: mqSubdomains};
  baseLayers['MapQuest OSM'] = new L.TileLayer(mqTileUrlPrefix+'/tiles/1.0.0/map/{z}/{x}/{y}.jpg', mqMapOpt);
  */

  // cartodb has some nice tiles too - both dark and light subtle maps - http://cartodb.com/basemaps/
  // (not available over https though - not on the right domain name anyway)
  Object.assign(baseLayers, createCartoLayers());

  // Google Maps - including ingress default (using the stock-intel API-key)
  baseLayers['Google Default Ingress Map'] = new L.GridLayer.GoogleMutant({
    type: 'roadmap',
    isDark: true,
    backgroundColor: '#0e3d4e',
    styles: [
      { featureType: 'all', elementType: 'all', stylers: [{ visibility: 'on' }, { hue: '#131c1c' }, { saturation: '-50' }, { invert_lightness: true }] },
      { featureType: 'water', elementType: 'all', stylers: [{ visibility: 'on' }, { hue: '#005eff' }, { invert_lightness: true }] },
      { featureType: 'poi', stylers: [{ visibility: 'off' }] },
      { featureType: 'transit', elementType: 'all', stylers: [{ visibility: 'off' }] },
      { featureType: 'road', elementType: 'labels.icon', stylers: [{ invert_lightness: !0 }] },
    ],
  });
  baseLayers['Google Roads'] = new L.GridLayer.GoogleMutant({ type: 'roadmap', isDark: false });
  const trafficMutant = new L.GridLayer.GoogleMutant({ type: 'roadmap', isDark: false });
  trafficMutant.addGoogleLayer('TrafficLayer');
  baseLayers['Google Roads + Traffic'] = trafficMutant;
  const transitMutant = new L.GridLayer.GoogleMutant({ type: 'roadmap', isDark: false });
  transitMutant.addGoogleLayer('TransitLayer');
  baseLayers['Google Roads + Transit'] = transitMutant;
  baseLayers['Google Satellite'] = new L.GridLayer.GoogleMutant({ type: 'satellite', isDark: true });
  baseLayers['Google Hybrid'] = new L.GridLayer.GoogleMutant({ type: 'hybrid', isDark: true });
  baseLayers['Google Terrain'] = new L.GridLayer.GoogleMutant({ type: 'terrain', isDark: false });

  console.assert(baseLayers[DEFAULT_MAP] !== undefined, `Default map layer "${DEFAULT_MAP}" not found in baseLayers`);
  return baseLayers;
}

/**
 * Creates and returns the default overlay layers for the map.
 * Sets up various overlay layers including portals, links, fields, and faction-specific layers.
 *
 * @function createDefaultOverlays
 * @returns {Object.<String, L.LayerGroup>} An object containing overlay layers for portals, links, fields, and factions
 */
function createDefaultOverlays() {
  const addLayers: Record<string, L.Layer> = {};

  const l0Layer = new IITC.filters.FilterLayer({
    name: 'Unclaimed/Placeholder Portals',
    filter: [
      { portal: true, data: { team: 'N' } },
      { portal: true, data: { level: undefined } },
    ],
  });
  addLayers[l0Layer.options.name] = l0Layer;
  for (let i = 1; i <= 8; i++) {
    const t = `Level ${i} Portals`;
    const portalsLayer = new IITC.filters.FilterLayer({
      name: t,
      filter: [
        { portal: true, data: { level: i, team: 'R' } },
        { portal: true, data: { level: i, team: 'E' } },
        { portal: true, data: { level: i, team: 'M' } },
      ],
    });
    addLayers[t] = portalsLayer;
  }

  const fieldsLayer = new IITC.filters.FilterLayer({
    name: 'Fields',
    filter: { field: true },
  });
  addLayers[fieldsLayer.options.name] = fieldsLayer;

  const linksLayer = new IITC.filters.FilterLayer({
    name: 'Links',
    filter: { link: true },
  });
  addLayers[linksLayer.options.name] = linksLayer;

  // faction-specific layers
  const resistanceLayer = new IITC.filters.FilterLayer({
    name: window.TEAM_NAME_RES,
    filter: { portal: true, link: true, field: true, data: { team: 'R' } },
  });
  const enlightenedLayer = new IITC.filters.FilterLayer({
    name: window.TEAM_NAME_ENL,
    filter: { portal: true, link: true, field: true, data: { team: 'E' } },
  });
  const machinaLayer = new IITC.filters.FilterLayer({
    name: window.TEAM_NAME_MAC,
    filter: { portal: true, link: true, field: true, data: { team: 'M' } },
  });

  // to avoid any favouritism, we'll put the player's own faction layer first
  if (window.PLAYER.team === 'RESISTANCE') {
    addLayers[resistanceLayer.options.name] = resistanceLayer;
    addLayers[enlightenedLayer.options.name] = enlightenedLayer;
  } else {
    addLayers[enlightenedLayer.options.name] = enlightenedLayer;
    addLayers[resistanceLayer.options.name] = resistanceLayer;
  }

  // and just put __MACHINA__ faction last
  addLayers[window.TEAM_NAME_MAC] = machinaLayer;

  return addLayers;
}

/**
 * Places marker icons with a 2D transform instead of the 3D one Leaflet uses.
 *
 * A 3D transform makes every icon a compositing layer of its own. With hundreds of label markers, as shown
 * by plugins at close zoom, the layers overflow the GPU memory of the compositor, and a pan rasterizes them
 * all again on every frame. With a 2D transform the icons are painted in the layer of their pane, which a pan
 * only moves. A dragged marker is still moved by L.Draggable with a 3D transform.
 *
 * @private
 */
function flattenMarkerTransforms() {
  if (!L.Browser.any3d) return;
  const prototype = L.Marker.prototype as MarkerInternals;
  const setPos = prototype._setPos;
  prototype._setPos = function (this: MarkerInternals, pos: L.Point) {
    setPos.call(this, pos);
    const transform = `translate(${pos.x}px,${pos.y}px)`;
    // L.DomUtil.TRANSFORM names the transform property of the browser
    if (this._icon) this._icon.style[L.DomUtil.TRANSFORM as 'transform'] = transform;
    if (this._shadow) this._shadow.style[L.DomUtil.TRANSFORM as 'transform'] = transform;
  };
}

// to be extended in app.js (or by plugins: `setup.priority = 'boot';`)
IITC.map.options = {
  preferCanvas: 'PREFER_CANVAS' in window ? (window.PREFER_CANVAS as boolean) : true, // default is TRUE
};

/**
 * Initializes the Leaflet map and configures various map layers and event listeners.
 * This function is responsible for setting up the base map,
 * including the default basemap tiles (CartoDB, Default Ingress Map, Google Maps),
 * and configuring the map's properties such as center, zoom, bounds, and renderer options.
 * It also clears the 'Loading, please wait' message from the map container.
 *
 * Important functionalities:
 * - Adds dummy divs to Leaflet control areas to accommodate IITC UI elements.
 * - Creates and adds base layers and overlays to the map.
 * - Configures event listeners for map movements, including aborting pending requests and refreshing map data.
 * - Manages cookies for map position and zoom level.
 * - Handles the 'iitcLoaded' hook to set the initial map view and evaluate URL parameters for portal selection.
 *
 * @memberof IITC.map
 */
IITC.map.setup = function () {
  setupCRS();
  flattenMarkerTransforms();

  document.getElementById('map')!.textContent = ''; // clear 'Loading, please wait'

  const map = L.map(
    'map',
    L.extend(
      {
        // proper initial position is now delayed until all plugins are loaded and the base layer is set
        center: [0, 0],
        zoom: 1,
        crs: L.CRS.S2,
        minZoom: window.MIN_ZOOM,
        // zoomAnimation: false,
        markerZoomAnimation: false,
        bounceAtZoomLimits: false,
        maxBoundsViscosity: 0.7,
        worldCopyJump: true,
      },
      IITC.map.options
    )
  );
  const max_lat = (map.options.crs as L.CRS & { projection: SphericalMercatorProjection }).projection.MAX_LATITUDE;
  map.setMaxBounds([
    [max_lat, 360],
    [-max_lat, -360],
  ]);

  L.Renderer.mergeOptions({
    padding: window.RENDERER_PADDING || 0.5,
  });

  // add empty div to leaflet control areas - to force other leaflet controls to move around IITC UI elements
  // TODO? move the actual IITC DOM into the leaflet control areas, so dummy <div>s aren't needed
  if (!IITC.utils.isSmartphone()) {
    // chat window area
    const chatControlArea = document.createElement('div');
    chatControlArea.className = 'leaflet-control';
    chatControlArea.style.width = '708px';
    chatControlArea.style.height = '108px';
    chatControlArea.style.pointerEvents = 'none';
    chatControlArea.style.margin = '0';
    (map as MapInternals)._controlCorners.bottomleft.appendChild(chatControlArea);
  }
  const baseLayers = createDefaultBaseMapLayers();
  const overlays = createDefaultOverlays();

  window.layerChooser = new window.LayerChooser(baseLayers, overlays, { map: map }).addTo(map);

  // as users often become confused if they accidentally switch a standard layer off, display a warning in this case
  const someStandardLayerOff = Object.values(overlays).some((layer) => !map.hasLayer(layer));
  if (someStandardLayerOff) {
    const portalDetails = document.getElementById('portaldetails')!;
    portalDetails.innerHTML = IITC.map.layerOffWarningTemplate;
    document.getElementById('enable_standard_layers')!.addEventListener('click', function () {
      Object.values(overlays).forEach((overlay) => {
        if (!map.hasLayer(overlay)) {
          map.addLayer(overlay);
        }
      });
      portalDetails.innerHTML = '';
    });
  }

  map.attributionControl.setPrefix('');

  /**
   * Override default Google Maps attribution to use Leaflet's native attribution control
   * instead of creating separate DOM elements. Extracts text content from Google's
   * attribution container and adds it to Leaflet's control.
   */
  L.GridLayer.GoogleMutant.prototype._setupAttribution = function (ev) {
    if (!this._map?.attributionControl) {
      return;
    }
    const pos = google.maps.ControlPosition;
    const container = ev.positions.get(pos.BOTTOM_RIGHT);
    const attribution = container?.querySelector('span')?.textContent;
    if (attribution) {
      this._attributionText = attribution; // Сохраняем текст атрибуции
      this._map.attributionControl.addAttribution(attribution);
    }
  };
  const originalGoogleMutantOnRemove = L.GridLayer.GoogleMutant.prototype.onRemove;
  L.GridLayer.GoogleMutant.prototype.onRemove = function (map: L.Map) {
    originalGoogleMutantOnRemove.call(this, map);
    if (this._attributionText && map.attributionControl) {
      map.attributionControl.removeAttribution(this._attributionText);
    }
  };

  window.map = map;

  // the layer the core draws portals, links and fields with, if enabled
  IITC.map.setupVectors();

  // map update status handling & update map hooks
  // ensures order of calls
  map.on('movestart', function () {
    window.requests.abort();
    window.startRefreshTimeout(-1);
  });
  map.on('moveend', function () {
    window.startRefreshTimeout(window.ON_MOVE_REFRESH * 1000);
  });

  // set a 'moveend' handler for the map to clear idle state. e.g. after mobile 'my location' is used.
  // possibly some cases when resizing desktop browser too
  map.on('moveend', window.idleReset);

  window.addResumeFunction(function () {
    window.startRefreshTimeout(window.ON_MOVE_REFRESH * 1000);
  });

  // create the map data requester
  IITC.map.request = new IITC.map.Request();

  // start the refresh process with a small timeout, so the first data request happens quickly
  // (the code originally called the request function directly, and triggered a normal delay for the next refresh.
  //  however, the moveend/zoomend gets triggered on map load, causing a duplicate refresh. this helps prevent that
  window.startRefreshTimeout(window.ON_MOVE_REFRESH * 1000);
};

IITC.map.initialize = function () {
  const map = window.map;
  const layerChooser = window.layerChooser;

  // set base layer
  const stored = layerChooser.getLayer(layerChooser.lastBaseLayerName);
  map.addLayer((stored || layerChooser.getLayer(DEFAULT_MAP))!);

  // (setting an initial position, before a base layer is added, causes issues with leaflet) // todo check
  let pos = getPosition();
  if (!pos) {
    pos = { center: [0, 0], zoom: 1 };
    map.locate({ setView: true });
  }
  // `reset`, an option of Leaflet left out of its types, sets the view anew
  map.setView(pos.center, pos.zoom, { reset: true } as L.ZoomPanOptions);

  parseURLParameters();

  // todo check
  // leaflet no longer ensures the base layer zoom is suitable for the map (a bug? feature change?), so do so here
  map.on('baselayerchange', function () {
    map.setZoom(map.getZoom());
    layerChooser.notifyBaseLayerChange();
  });

  // also fire for the initial base layer
  layerChooser.notifyBaseLayerChange();

  // Start map refresh (after Map location is set)
  IITC.map.request.start();

  // Store the map position in cookies on moveend
  map.on('moveend', function (this: L.Map) {
    const center = this.getCenter().wrap();
    // numbers, as always: the cookie takes them as text
    window.writeCookie('ingress.intelmap.lat', center.lat as unknown as string);
    window.writeCookie('ingress.intelmap.lng', center.lng as unknown as string);
    window.writeCookie('ingress.intelmap.zoom', this.getZoom() as unknown as string);
  });
};

const parseURLParameters = () => {
  // read here ONCE, so the URL is only evaluated one time after the
  // necessary data has been loaded.
  const pllParam = window.getURLParam('pll');
  if (pllParam) {
    const pll = pllParam.split(',');
    const center = normLL(pll[0], pll[1]).center;
    const latLng = new L.LatLng(center[0], center[1]);
    IITC.portal.selectWhenLoadedByLatLng(latLng);
  }

  const urlPGuid = window.getURLParam('pguid');
  if (urlPGuid) {
    IITC.portal.selectWhenLoadedByGuid(urlPGuid);
  }
};

IITC.registerLegacyAliases(IITC.map, {
  setupMap: 'setup',
  mapOptions: 'options',
  mapDataRequest: 'request',
});
