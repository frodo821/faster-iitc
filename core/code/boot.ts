/**
 * @file These functions set up specific areas after the boot function created a basic framework.
 *       All of these functions should only ever be run once.
 * @module boot
 */

import type { DialogBox } from './dialog';

/** An entry of a changelog, as builds and plugins write it. */
export interface ChangelogEntry {
  version: unknown;
  changes?: unknown[];
}

/** What a userscript manager tells of a script (GM_info.script); a plugin wrapper passes it on. */
export interface UserscriptInfo {
  name?: unknown;
  version?: string;
  description?: string;
}

/**
 * Information on IITC (window.script_info) or a plugin (the `info` of its setup), as the build inserts it and the
 * wrapper passes it on; boot collects that of the plugins in window.bootPlugins.info, for About IITC.
 */
export interface ScriptInfo {
  buildName?: string;
  dateTimeVersion?: string;
  pluginId?: string;
  /** missing where the userscript manager gives no GM_info */
  script?: UserscriptInfo;
  changelog?: ChangelogEntry[];
  /** what stopped the setup of a plugin, added by boot */
  error?: unknown;
}

/** The setup function of a plugin, as its wrapper pushes it to window.bootPlugins. */
interface PluginSetup {
  (): void;
  info?: ScriptInfo;
  /** a name of PRIORITIES, or a number; `normal` if none */
  priority?: string | number;
}

/** The OverlappingMarkerSpiderfier library (core/external/oms.min.js). */
interface Spiderfier {
  addListener(event: 'click', listener: (marker: L.Marker) => void): void;
  addListener(event: 'spiderfy' | 'unspiderfy', listener: (markers: L.Marker[]) => void): void;
  addMarker(marker: L.Marker): void;
  removeMarker(marker: L.Marker): void;
  unspiderfy(): void;
}

interface SpiderfierConstructor {
  new (
    map: L.Map,
    options?: { keepSpiderfied?: boolean; legWeight?: number; legColors?: { usual: string; highlighted: string }; [key: string]: unknown }
  ): Spiderfier;
}

declare global {
  interface Window {
    /** the device id the Intel page may set */
    deviceID?: string;
  }
  interface Window {
    /** the plugins to start, which boot empties; it then keeps the info of those started in `info` */
    bootPlugins: PluginSetup[] & { info?: ScriptInfo[] };
    /** what the build and the userscript manager tell of IITC itself */
    script_info: ScriptInfo;
    /** true once IITC and the plugins have started, just before the iitcLoaded hook */
    iitcLoaded: boolean;
    L_NO_TOUCH: boolean;
    OverlappingMarkerSpiderfier: SpiderfierConstructor;
    oms: Spiderfier;
    setupOMS(): void;
    registerMarkerForOMS(marker: L.Marker): void;
  }
}

/** `L.DivIcon.ColoredSvg`: the marker pin of core, in a color of its own. */
interface ColoredSvgOptions extends L.DivIconOptions {
  svgTemplate?: string;
  color?: string;
}

interface ColoredSvg extends L.DivIcon {
  options: ColoredSvgOptions;
}

interface ColoredSvgConstructor {
  new (color?: string, options?: ColoredSvgOptions): ColoredSvg;
  prototype: ColoredSvg;
}

declare module 'leaflet' {
  // eslint-disable-next-line @typescript-eslint/no-namespace -- the static members of Leaflet classes
  namespace DivIcon {
    // eslint-disable-next-line no-var -- a class core adds to Leaflet
    var ColoredSvg: ColoredSvgConstructor;
  }
}

// the factories of the divIcons, which boot replaces, and L.CanvasIconLayer, which it loads
interface BootLeaflet {
  divIcon: ((options?: L.DivIconOptions) => L.DivIcon) & { coloredSvg?: (color?: string, options?: ColoredSvgOptions) => ColoredSvg };
  CanvasIconLayer: unknown;
}

// the parts of Leaflet that @types/leaflet leaves out, which the setup reaches
interface DivIconPrototype {
  initialize(this: ColoredSvg, options?: L.DivIconOptions): void;
}
type MapInternals = L.Map & { _container: HTMLElement };
type MarkerInternals = L.Marker & { _map?: L.Map };

// filled in by the build; a constant, as esbuild would join it to a string it is added to
const BUILD_DATE = '@build_date@';

/**
 * Marks the body on browsers that refuse the bundled icon font, so its stylesheet can fall back to the accessible labels
 *
 * @function setupIconFont
 */
function setupIconFont() {
  if (!document.fonts) return;

  const markUnavailable = function () {
    document.body.classList.add('icons-unavailable');
  };

  // A browser told to ignore page fonts still reports the face as loaded, so
  // the font is measured rather than asked about: its ligature collapses the
  // five characters of an icon name into a single glyph, which no fallback does
  const isDrawn = function () {
    const width = function (family: string) {
      const probe = document.createElement('span');
      probe.textContent = 'close';
      probe.style.cssText = 'position:absolute;visibility:hidden;white-space:nowrap;font-size:100px;font-family:' + family;
      document.body.appendChild(probe);
      const measured = probe.offsetWidth;
      probe.remove();
      return measured;
    };
    return width('"IITC Material Symbols",monospace') !== width('monospace');
  };

  document.fonts
    .load('1em "IITC Material Symbols"', 'close')
    .then(function () {
      if (!isDrawn()) markUnavailable();
    })
    .catch(markUnavailable);
}

/**
 * Initializes Ingress markers with custom icons.
 * @function setupIngressMarkers
 */
function setupIngressMarkers() {
  L.Icon.Default.mergeOptions({
    iconUrl: '@include_img:images/marker-ingress.png@',
    iconRetinaUrl: '@include_img:images/marker-ingress-2x.png@',
    shadowUrl: '@include_img:external/images/marker-shadow.png@',
  });
  L.Icon.Default.imagePath = ' '; // in order to suppress _detectIconPath (it fails with data-urls)

  document.body.insertAdjacentHTML(
    'beforeend',
    [
      '<svg>',
      // search.js, distance-to-portal.user.js, draw-tools.user.js
      '<symbol id="marker-icon" viewBox="0 0 25 41">',
      '<path d="M1.36241844765,18.67488124675 A12.5,12.5 0 1,1 23.63758155235,18.67488124675 L12.5,40.5336158073 Z" style="stroke:none;" />',
      '<path d="M1.80792170975,18.44788599685 A12,12 0 1,1 23.19207829025,18.44788599685 L12.5,39.432271175 Z" style="stroke:#000000; stroke-width:1px; stroke-opacity: 0.15; fill: none;" />',
      '<path d="M2.921679865,17.8803978722 A10.75,10.75 0 1,1 22.078320135,17.8803978722 L12.5,36.6789095943 Z" style="stroke:#ffffff; stroke-width:1.5px; stroke-opacity: 0.35; fill: none;" />',
      '<path d="M19.86121593215,17.25 L12.5,21.5 L5.13878406785,17.25 L5.13878406785,8.75 L12.5,4.5 L19.86121593215,8.75 Z M7.7368602792,10.25 L17.2631397208,10.25 L12.5,18.5 Z M12.5,13 L7.7368602792,10.25 M12.5,13 L17.2631397208,10.25 M12.5,13 L12.5,18.5 M19.86121593215,17.25 L16.39711431705,15.25 M5.13878406785,17.25 L8.60288568295,15.25 M12.5,4.5 L12.5,8.5" style="stroke:#ffffff; stroke-width:1.25px; stroke-opacity: 1; fill: none;" />',
      '</symbol>',
      '</svg>',
    ].join('\\n')
  );

  L.DivIcon.ColoredSvg = L.DivIcon.extend({
    options: {
      iconSize: [25, 41],
      iconAnchor: [12, 41],
      tooltipAnchor: IITC.map.tooltipAnchors.pinHead,
      className: 'leaflet-div-icon-iitc-generic-marker',
      // ^ actually any name, just to prevent default
      // ^ (as it's inappropriately styled)
      svgTemplate: '<svg style="fill: {color}"><use xlink:href="#marker-icon"/></svg>',
      color: '#a24ac3', // for draw-tools:
      // L.DivIcon does not use the option `color`, but we store it here to
      // be able to simply retrieve the color for serializing markers
    },
    initialize: function (this: ColoredSvg, color?: string, options?: ColoredSvgOptions) {
      (L.DivIcon.prototype as unknown as DivIconPrototype).initialize.call(this, options);
      if (color) {
        this.options.color = color;
      }
      this.options.html = L.Util.template(this.options.svgTemplate!, { color: this.options.color });
    },
  }) as unknown as ColoredSvgConstructor;

  // Leaflet v2 backwards compability
  /** @deprecated use: d = new L.DivIcon() */
  (L as unknown as BootLeaflet).divIcon = function (options?: L.DivIconOptions) {
    return new L.DivIcon(options);
  };

  /** @deprecated use: d = new L.DivIcon.ColoredSvg() */
  (L as unknown as BootLeaflet).divIcon.coloredSvg = function (color?: string, options?: ColoredSvgOptions) {
    return new L.DivIcon.ColoredSvg(color, options);
  };
}

/**
 * Checks if the IITC is being run on the official Intel URL. If not, it displays a warning dialog.
 * @function checkingIntelURL
 */
function checkingIntelURL() {
  // on until the warning is dismissed; declared on no options page, so it stays in this browser
  if (window.location.hostname !== 'intel.ingress.com' && IITC.options.get('iitc.intelUrlWarning', true)) {
    window.dialog({
      title: 'IITC Warning',
      html: '<p>You are running IITC on a non-standard Intel domain. Correct behavior is not guaranteed. It is recommended to use the IITC at <a href="https://intel.ingress.com">intel.ingress.com</a></p>',
      dialogClass: 'ui-dialog-non-standard-intel',
      buttons: {
        "Don't remind me": function (this: HTMLElement) {
          ($(this) as DialogBox).dialog('close');
          IITC.options.set('iitc.intelUrlWarning', false);
        },
        Dismiss: function (this: HTMLElement) {
          ($(this) as DialogBox).dialog('close');
        },
      },
    });
  }
}

/**
 * Sets up the OverlappingMarkerSpiderfier (OMS) library for handling overlapping markers on the map.
 * OMS doesn't cancel the original click event, so the topmost marker will get a click event while spiderfying.
 * Also, OMS only supports a global callback for all managed markers. Therefore, we will use a custom event that gets fired
 * for each marker.
 * @function setupOMS
 */
window.setupOMS = function () {
  window.oms = new window.OverlappingMarkerSpiderfier(window.map, {
    keepSpiderfied: true,
    legWeight: 3.5,
    legColors: {
      usual: '#FFFF00',
      highlighted: '#FF0000',
    },
  });

  window.oms.addListener('click', function (marker) {
    window.map.closePopup();
    marker.fireEvent('spiderfiedclick', { target: marker });
  });
  window.oms.addListener('spiderfy', function () {
    window.map.closePopup();
  });
  (window.map as MapInternals)._container.addEventListener(
    'keypress',
    function (ev) {
      if (ev.keyCode === 27) {
        // Esc
        window.oms.unspiderfy();
      }
    },
    false
  );
};

/**
 * Registers a marker with the OverlappingMarkerSpiderfier to manage its click events.
 * @function registerMarkerForOMS
 * @param {L.Marker} marker - The Leaflet marker to be managed by OMS.
 */
window.registerMarkerForOMS = function (marker: L.Marker) {
  marker.on('add', function () {
    window.oms.addMarker(marker);
  });
  marker.on('remove', function () {
    window.oms.removeMarker(marker);
  });
  if ((marker as MarkerInternals)._map) {
    // marker has already been added
    window.oms.addMarker(marker);
  }
};

// BOOTING ///////////////////////////////////////////////////////////

/**
 * Prepares plugins to load by sorting them based on their specified priority.
 * @function prepPluginsToLoad
 * @returns {Function} A loader function that loads plugins up to a specified priority.
 */
function prepPluginsToLoad() {
  const priorities: Record<string, number> = {
    lowest: 100,
    low: 75,
    normal: 50,
    high: 25,
    highest: 0,
    boot: -100,
  };

  function getPriority(data: PluginSetup | undefined) {
    const v = (data && data.priority) || 'normal';
    let prio = v in priorities ? priorities[v] : v;
    if (typeof prio !== 'number') {
      log.warn('wrong plugin priority specified: ', v);
      prio = priorities.normal;
    }
    return prio;
  }

  if (!window.script_info.script) {
    log.warn('GM_info is not provided (improper userscript manager?)'); // IITC-Mobile for iOS
  }

  // executes setup function of plugin
  // and collects info for About IITC
  function safeSetup(this: unknown, setup: PluginSetup | undefined) {
    if (!setup) {
      log.warn('plugin must provide setup function');
      return;
    }
    let info = setup.info;
    if (typeof info !== 'object') {
      log.warn('plugin does not have proper wrapper:', setup);
      info = {};
    }
    try {
      setup.call(this);
    } catch (err) {
      const name = (info.script && info.script.name) || info.pluginId;
      log.error('error starting plugin: ' + name, '\n' + err, '\nsetup: ', setup);
      info.error = err;
    }
    pluginsInfo.push(info);
  }

  if (window.bootPlugins) {
    // sort plugins by priority
    window.bootPlugins.sort(function (a, b) {
      return getPriority(a) - getPriority(b);
    });
  } else {
    window.bootPlugins = [];
  }

  const pluginsInfo: ScriptInfo[] = []; // for About IITC
  window.bootPlugins.info = pluginsInfo;

  // loader function returned
  // if called with parameter then load plugins with priorities up to specified
  return function (prio?: string) {
    while (window.bootPlugins[0]) {
      if (prio && getPriority(window.bootPlugins[0]) > priorities[prio]) {
        break;
      }
      safeSetup(window.bootPlugins.shift());
    }
  };
}

/**
 * update Z-Index of plugins buttons in leaflet container
 */
function updateControlBarZIndex() {
  document.querySelectorAll<HTMLElement>('.leaflet-control-container .leaflet-top.leaflet-left > *').forEach((element, index) => {
    element.style.zIndex = (10100 - index).toString();
  });
}

/**
 * The main boot function that initializes IITC. It is responsible for setting up the map,
 * loading plugins, and initializing various components of IITC.
 * @function boot
 */
function boot() {
  log.log('loading done, booting. Built: ' + BUILD_DATE);
  if (window.deviceID) {
    log.log('Your device ID: ' + window.deviceID);
  }
  setupIconFont();
  IITC.smartphone._runBeforeBoot();
  window.runOnAppBeforeBoot();

  const loadPlugins = prepPluginsToLoad();
  loadPlugins('boot');

  window.setupDialogs();
  checkingIntelURL();
  setupIngressMarkers();
  window.extractFromStock();
  window.setupIdle();
  IITC.map.tiles.setupParams();
  IITC.map.setup();
  window.setupOMS();
  window.ornaments.setup();
  window.layerChooser._lastPriority = 1000; // plugins overlays have priority >1000
  IITC.popover.setup();
  IITC.chat.setup();
  window.updateGameScore();
  window.search.setup();
  IITC.portal.details.setup();
  window.setupRedeem();
  window.setupSidebar();
  IITC.options._setupWindow();
  IITC.about.setup();
  IITC.statusbar.init();

  loadPlugins();

  IITC.smartphone._runAfterBoot();
  window.runOnAppAfterBoot();

  IITC.map.initialize();

  window.iitcLoaded = true;
  window.runHooks('iitcLoaded');

  updateControlBarZIndex();
}

try {
  // eslint-disable-next-line
  '@include_raw:external/autolink-min.js@';

  window.L_NO_TOUCH = navigator.maxTouchPoints === 0; // prevent mobile style on desktop https://github.com/IITC-CE/ingress-intel-total-conversion/pull/189
  // eslint-disable-next-line
  '@include_raw:external/leaflet-src.js@';
  // eslint-disable-next-line
  '@include_raw:external/L.Geodesic.js@';
  // eslint-disable-next-line
  '@include_raw:external/Leaflet.GoogleMutant.js@';
  // eslint-disable-next-line
  '@include_raw:external/oms.min.js@';
  // eslint-disable-next-line
  '@include_raw:external/earcut.min.js@';
  // the libraries fill in module.exports, a function that takes Leaflet
  (L as unknown as BootLeaflet).CanvasIconLayer = (function (module: { exports?: (leaflet: typeof L) => unknown }) {
    '@include_raw:external/rbush.min.js@';
    '@include_raw:external/leaflet.canvas-markers.js@';
    return module;
  })({}).exports!(L);

  // eslint-disable-next-line
  '@include_raw:external/jquery-4.0.0.min.js@';
  // eslint-disable-next-line
  '@include_raw:external/jquery-migrate-4.0.2.js@';
  // eslint-disable-next-line
  '@include_raw:external/jquery-ui-1.14.2.min.js@';
  // eslint-disable-next-line
  '@include_raw:external/taphold.js@';
  // eslint-disable-next-line
  '@include_raw:external/jquery.qrcode.min.js@';
  // eslint-disable-next-line
  '@include_raw:external/Sortable-1.15.7.min.js@';
} catch (e) {
  log.error("External's js loading failed");
  throw e;
}

if (document.readyState === 'complete') {
  // IITCm
  setTimeout(boot);
} else {
  window.addEventListener('load', function () {
    setTimeout(boot);
  });
}
