// @author         danielatkins
// @name           Overlay KML / GPX / GeoJSON
// @category       Layer
// @version        0.3.4
// @description    Allow users to overlay their own KML / GPX / GeoJSON files on top of IITC.

import type { Feature } from 'geojson';

type Properties = Record<string, unknown>;
type KmlFeature = Feature<GeoJSON.Geometry, Properties>;

/** The simplestyle of a feature, as Leaflet path options; its tables are kept on the function. */
interface SimpleStyle {
  (feature: KmlFeature): Record<string, unknown>;
  defaults: Record<string, string | number>;
  Point: Record<string, string>;
  map: Record<string, string>;
}

/** What each feature is made into: Leaflet GeoJSON options, with options of their tooltips and popups. */
interface LayerOptions {
  pointToLayer?(feature: KmlFeature, latlng: L.LatLng): L.Layer;
  onEachFeature?(this: LayerOptions, feature: KmlFeature, layer: L.Layer): void;
  style?: SimpleStyle;
  tooltipOptions?: L.TooltipOptions;
  popupOptions?: L.PopupOptions;
}

/** A layer loaded by Leaflet.FileLayer: the events it fires. */
interface FileLoadedEvent extends L.LeafletEvent {
  layer: L.GeoJSON;
  filename: string;
  format: string;
}
interface FileErrorEvent extends L.LeafletEvent {
  error: Error;
}

/** L.Control.FileLayerLoad, of Leaflet.FileLayer. */
interface FileLayerLoad extends L.Control {
  loader: L.Evented & { loadData(data: string, name: string, ext?: string): void };
}

interface FileLayerLeaflet {
  Control: {
    FileLayerLoad: { LABEL: string; TITLE: string };
    fileLayerLoad(options: object): FileLayerLoad;
  };
}

/** L.Icon.Web: an icon of an image on the web, sized to its height once loaded. */
interface WebIconOptions extends L.IconOptions {
  iconHeight: number;
}
interface WebIcon extends L.Icon<WebIconOptions> {
  _createImg(src: string, el?: HTMLImageElement): HTMLImageElement;
}
interface WebIconLeaflet {
  Icon: { Web: new (url: string, options?: Partial<WebIconOptions>) => WebIcon };
  icon: { web(url: string, options?: Partial<WebIconOptions>): WebIcon };
}
/** The methods of L.Icon this plugin calls on its own icon. */
interface IconPrototype {
  initialize(this: WebIcon, options?: Partial<WebIconOptions>): void;
  _createImg(this: WebIcon, src: string, el?: HTMLImageElement): HTMLImageElement;
}

type EventHandlers = Record<string, Record<string, (e: never) => void>>;

interface OverlayKML {
  simpleStyle: SimpleStyle;
  iconSizes: {
    iconSize: L.PointTuple;
    iconAnchor: L.PointTuple;
    popupAnchor: L.PointTuple;
    tooltipAnchor: L.PointTuple;
    shadowSize: L.PointTuple;
  };
  layerOptions: LayerOptions;
  options: { fileSizeLimit: number; fitBounds: boolean; addToMap: boolean; layerOptions: LayerOptions };
  events: EventHandlers;
  lastLayer?: L.Layer;
  label: string;
  control: FileLayerLoad;
}

declare global {
  interface Window {
    toGeoJSON: unknown;
  }
  interface IITCPlugins {
    overlayKML: OverlayKML;
  }
}

// the library included in loadLeafletFileLayer
declare const toGeoJSON: unknown;

const changelog = [
  { version: '0.3.4', changes: ['Refactoring: update Leaflet API usage'] },
  {
    version: '0.3.32',
    changes: ['Refactoring: fix eslint'],
  },
  {
    version: '0.3.2',
    changes: ['Version upgrade due to a change in the wrapper: plugin icons are now vectorized'],
  },
  {
    version: '0.3.1',
    changes: ['Version upgrade due to a change in the wrapper: added plugin icon'],
  },
];

// use own namespace for plugin
const overlayKML = {} as OverlayKML;
window.plugin.overlayKML = overlayKML;

// https://github.com/mapbox/simplestyle-spec
// https://github.com/mapbox/mapbox.js/blob/publisher-production/src/simplestyle.js
// edit: http://geojson.io/

// https://github.com/mapbox/simplestyle-spec/tree/master/1.1.0
overlayKML.simpleStyle = (function () {
  function style(feature: KmlFeature) {
    const s: Record<string, unknown> = {};
    const Props = feature.properties || {};
    // the tables of the style, as SimpleStyle has them
    const map = (style as unknown as Record<string, Record<string, string> | undefined>)[feature.geometry.type] || (style as SimpleStyle).map;
    for (const prop in map) {
      s[map[prop]] = prop in Props ? Props[prop] : (style as SimpleStyle).defaults[prop] || '';
    }
    return s;
  }

  style.defaults = {
    'marker-size': 'medium',
    'marker-color': '#7e7e7e',
    stroke: '#555555',
    'stroke-opacity': 1.0,
    'stroke-width': 2,
    fill: '#555555',
    'fill-opacity': 0.5,
  };

  style.Point = {
    'marker-color': 'color',
    // 'marker-size'
    // 'marker-symbol'
  };

  style.map = {
    // 'title'
    // 'description'
    stroke: 'color',
    'stroke-opacity': 'opacity',
    'stroke-width': 'weight',
    fill: 'fillColor',
    'fill-opacity': 'fillOpacity',
  };

  return style as SimpleStyle;
})();
// Note: marker styling is not implemented to avoid mapbox API dependency
// Ref: https://docs.mapbox.com/mapbox.js/api/v3.2.0/l-mapbox-marker-style/
// API source: https://github.com/mapbox/mapbox.js/blob/publisher-production/src/marker.js
// Sample implementation: http://bl.ocks.org/tmcw/3861338

// See also:
//   - geojsonCSS: https://wiki.openstreetmap.org/wiki/Geojson_CSS
//     Sample implementation: https://github.com/albburtsev/Leaflet.geojsonCSS

overlayKML.iconSizes = {
  iconSize: [16, 24],
  iconAnchor: [8, 24],
  popupAnchor: [1, -20],
  tooltipAnchor: [1, -16],
  shadowSize: [24, 24],
};

overlayKML.layerOptions = {
  // https://leafletjs.com/reference.html#geojson-pointtolayer
  pointToLayer: function (feature: KmlFeature, latlng: L.LatLng) {
    let icon;
    if (feature.properties.icon) {
      icon = (L as unknown as WebIconLeaflet).icon.web(feature.properties.icon as string);
    } else {
      let color = feature.properties.color as string | undefined;
      if (!color) {
        const style = overlayKML.layerOptions.style;
        color = (style && style.defaults && style.defaults['marker-color']) as string | undefined;
      }
      icon = new L.DivIcon.ColoredSvg(color as string | undefined, overlayKML.iconSizes);
    }
    // old icon: new L.Icon.Default(overlayKML.iconSizes);
    return new L.Marker(latlng, { icon: icon });
  },

  // https://leafletjs.com/reference.html#geojson-oneachfeature
  onEachFeature: function (this: LayerOptions, feature: KmlFeature, layer: L.Layer) {
    const properties = feature.properties;
    if (properties.name) {
      // https://leafletjs.com/reference.html#geojson-bindtooltip
      layer.bindTooltip(properties.name as string, this.tooltipOptions);
    }
    if (properties.description) {
      // https://leafletjs.com/reference.html#geojson-bindpopup
      layer.bindPopup(properties.description as string, this.popupOptions);
    }
  },

  // https://leafletjs.com/reference.html#geojson-style
  style: overlayKML.simpleStyle,
};

// https://github.com/makinacorpus/Leaflet.FileLayer#usage
overlayKML.options = {
  fileSizeLimit: 4096,
  fitBounds: true,
  addToMap: true,
  layerOptions: overlayKML.layerOptions,
};

// predefined handlers
overlayKML.events = {
  'data:error': {
    alert: function (e: FileErrorEvent) {
      console.warn(e);
      window.dialog({ title: 'Error', text: e.error.message });
    },
  },

  'data:loaded': {
    singleLayer: function (e: FileLoadedEvent) {
      // ensure that previous layer removed on new load
      // (it stays available in layer chooser)
      // see issue when loadin several files at once: https://github.com/makinacorpus/Leaflet.FileLayer/issues/68
      if (overlayKML.lastLayer) {
        overlayKML.lastLayer.remove();
      }
      overlayKML.lastLayer = e.layer;
    },
    layerChooser: function (e: FileLoadedEvent) {
      // to add loaded file to layer chooser
      // todo do not store layers to localStorage
      window.layerChooser.addOverlay(e.layer, e.filename);
    },
  },
};

function setupWebIcon() {
  (L as unknown as WebIconLeaflet).Icon.Web = L.Icon.extend({
    options: {
      className: 'leaflet-marker-web-icon',
      iconHeight: overlayKML.iconSizes.iconSize[1],
    },
    initialize: function (this: WebIcon, url: string, options?: Partial<WebIconOptions>) {
      (L.Icon.prototype as unknown as IconPrototype).initialize.call(this, options);
      this.options.iconUrl = this.options.iconUrl || url;
    },
    _createImg: function (this: WebIcon, src: string, el?: HTMLImageElement) {
      el = el || document.createElement('img');
      // a size and an anchor of numbers, as this sets them
      const o = this.options as WebIconOptions & { iconSize: L.PointTuple; iconAnchor: L.PointTuple };
      if (!o.iconSize) {
        el.onload = function () {
          o.iconSize = [el!.width * (o.iconHeight / el!.height), o.iconHeight];
          el!.style.width = o.iconSize[1] + 'px';
          el!.style.height = o.iconSize[0] + 'px';
          o.iconAnchor = [o.iconSize[0] / 2, o.iconSize[1] / 2];
          el!.style.marginLeft = -o.iconAnchor[0] + 'px';
          el!.style.marginTop = -o.iconAnchor[1] + 'px';
        };
      }
      return (L.Icon.prototype as unknown as IconPrototype)._createImg.call(this, src, el);
    },
  }) as unknown as WebIconLeaflet['Icon']['Web'];

  (L as unknown as WebIconLeaflet).icon.web = function (url, options) {
    return new (L as unknown as WebIconLeaflet).Icon.Web(url, options);
  };
}

// icon from http://hawcons.com (Hawcons.zip/Hawcons/SVG/Documents/Grey/Filled/icon-98-folder-upload.svg)
overlayKML.label =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="1 0 32 32" width="20" height="100%">' +
  '<path d="M16,27 L3.99328744,27 C2.89971268,27 2,26.1085295 2,25.008845 L2,14 L31,14 L31,25.0049107 C31,26.1073772 30.1075748,27 29.0067126,27 L17,27 L17,18 L20.25,21.25 L21,20.5 L16.5,16 L12,20.5 L12.75,21.25 L16,18 L16,27 L16,27 Z M2,13 L2,6.991155 C2,5.88967395 2.89666625,5 4.00276013,5 L15,5 L17,9 L28.9941413,9 C30.1029399,9 31,9.8932319 31,10.9950893 L31,13 L2,13 L2,13 L2,13 Z" />' +
  '</svg>';

function setup() {
  loadLeafletFileLayer();
  setupWebIcon();

  (L as unknown as FileLayerLeaflet).Control.FileLayerLoad.LABEL = overlayKML.label;
  const control = (L as unknown as FileLayerLeaflet).Control.fileLayerLoad(overlayKML.options).addTo(window.map) as FileLayerLoad;
  overlayKML.control = control;

  for (const event in overlayKML.events) {
    const tasks = overlayKML.events[event];
    for (const handler in tasks) {
      control.loader.on(event, tasks[handler] as L.LeafletEventHandlerFn);
    }
  }

  /* customization sample: alternative markers based on CircleMarker
  // (much faster with large amounts of markers 'cause of using Canvas renderer)
  overlayKML.layerOptions.pointToLayer = function (feature, latlng) {
    return L.circleMarker(latlng, { radius: 4 });
  };
  */

  /* customization sample: permanents labels for features
  // N.B. for KML with a lot of features labels also need some special styling
  //      to reduce cluttering and overlapping.
  overlayKML.layerOptions.tooltipOptions = { permanent: true };
  */

  // customization sample: do not bind toolip/popup
  // delete overlayKML.layerOptions.onEachFeature;

  /* customization sample: override simplestyle defaults
  L.extend(overlayKML.simpleStyle.defaults, {
    'marker-color': '#a24ac3',
    'stroke': '#a24ac3'
  });
  */

  // customization sample: use default styles
  // delete overlayKML.layerOptions.style;

  /* customization sample: former styling function
  // (https://github.com/iitc-project/ingress-intel-total-conversion/pull/727)
  // N.B.: this way of styling is nonstandard and thus not recommended
  // see alternatives higher in the text
  overlayKML.layerOptions.style = function (feature) {
    return feature.properties.style;
  };
  */

  /* more customization samples:
  function setup () {

    // add new handler
    overlayKML.control.on('data:loaded', function (e) { // single layer in chooser
      e.layer.on('remove', function (ev) { layerChooser.removeLayer(ev.target); });
    });

    // remove some predefined handlers
    overlayKML.control.off('data:loaded', overlayKML.events['data:loaded'].singleLayer);

  }
  setup.priority = 'low';
  */
}

function loadLeafletFileLayer() {
  try {
    // https://github.com/mapbox/togeojson/
    // eslint-disable-next-line
    ('@include_raw:external/togeojson.js@');
  } catch (e) {
    console.error('togeojson.js loading failed');
    throw e;
  }

  window.toGeoJSON = toGeoJSON;

  try {
    // https://github.com/makinacorpus/Leaflet.FileLayer/
    // eslint-disable-next-line
    ('@include_raw:external/leaflet.filelayer.js@');
  } catch (e) {
    console.error('leaflet.filelayer.js loading failed');
    throw e;
  }
}
