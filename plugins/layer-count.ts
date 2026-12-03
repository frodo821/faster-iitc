// @author         fkloft
// @name           Layer count
// @category       Info
// @version        0.2.5
// @description    Allow users to count nested fields

import type { FieldLayer } from '../core/code/map_renderer';

// what the count reads of a field, or of a polygon of draw tools: its rings in layer points once drawn
type Rings = { _rings?: L.Point[][]; _latlngs: L.LatLng[] };

// the polygons of draw tools, by the Leaflet.Geodesic of core
type GeodesicLeaflet = { GeodesicPolygon: new (...args: never[]) => L.Polygon };

declare global {
  interface IITCPlugins {
    layerCount: Record<string, never>;
  }
}

const changelog = [
  {
    version: '0.2.5',
    changes: ['Refactoring: fix eslint'],
  },
  {
    version: '0.2.4',
    changes: ['Version upgrade due to a change in the wrapper: plugin icons are now vectorized'],
  },
  {
    version: '0.2.3',
    changes: ['Version upgrade due to a change in the wrapper: added plugin icon'],
  },
];

// use own namespace for plugin
const layerCount = {};
window.plugin.layerCount = layerCount;

let tooltip: HTMLElement;
function calculate(ev: L.LeafletMouseEvent) {
  const point = ev.layerPoint;
  const fields: Record<string, FieldLayer> = window.fields;
  let layersRes = 0,
    layersEnl = 0,
    layersDrawn = 0;

  for (const guid in fields) {
    const field = fields[guid] as FieldLayer & Rings;

    // we don't need to check the field's bounds first. pnpoly is pretty simple math.
    // Checking the bounds is about 50 times slower than just using pnpoly
    const rings = field._rings ? field._rings[0] : [];
    if (!rings.length) {
      for (let i = 0, len = field._latlngs.length; i < len; i++) {
        rings.push(window.map.latLngToLayerPoint(field._latlngs[i]));
      }
    }
    if (window.pnpoly(rings, point)) {
      if (field.options.team === window.TEAM_ENL) {
        layersEnl++;
      } else if (field.options.team === window.TEAM_RES) {
        layersRes++;
      }
    }
  }

  if (window.plugin.drawTools) {
    window.plugin.drawTools.drawnItems.eachLayer(function (drawn: L.Layer) {
      const layer = drawn as L.Layer & Rings;
      if (layer instanceof (L as unknown as GeodesicLeaflet).GeodesicPolygon && layer._rings && window.pnpoly(layer._rings[0], point)) {
        layersDrawn++;
      }
    });
  }

  let content;
  if (layersRes !== 0 && layersEnl !== 0) {
    content = 'Res: ' + layersRes + ' + Enl: ' + layersEnl + ' = ' + (layersRes + layersEnl) + ' fields';
  } else if (layersRes !== 0) {
    content = 'Res: ' + layersRes + ' field(s)';
  } else if (layersEnl !== 0) {
    content = 'Enl: ' + layersEnl + ' field(s)';
  } else {
    content = 'No fields';
  }
  if (layersDrawn !== 0) {
    content += '; draw: ' + layersDrawn + ' polygon(s)';
  }
  tooltip.innerHTML = content;
}

function setup() {
  const style = document.createElement('style');
  style.type = 'text/css';
  style.textContent = '@include_string:layer-count.css@';
  document.head.append(style);

  const LayerCount = L.Control.extend({
    options: {
      position: 'topleft',
    },

    onAdd: function (map: L.Map) {
      const button = document.createElement('a');
      button.className = 'leaflet-bar-part';
      button.addEventListener(
        'click',
        function toggle(this: HTMLAnchorElement) {
          const btn = this; // eslint-disable-line @typescript-eslint/no-this-alias -- the name patches may look for
          if (btn.classList.contains('active')) {
            map.off('click', calculate);
            btn.classList.remove('active');
          } else {
            map.on('click', calculate);
            btn.classList.add('active');
            setTimeout(function () {
              tooltip.textContent = 'Click on map';
            }, 10);
          }
        },
        false
      );
      button.dataset.popover = 'Count nested fields';
      button.setAttribute('aria-label', 'Count nested fields');

      tooltip = document.createElement('div');
      tooltip.className = 'leaflet-control-layer-count-tooltip';
      button.appendChild(tooltip);

      const container = document.createElement('div');
      container.className = 'leaflet-control-layer-count leaflet-bar';
      container.appendChild(button);
      return container;
    },

    onRemove: function (map: L.Map) {
      map.off('click', calculate);
    },
  });
  const ctrl = new LayerCount();
  ctrl.addTo(window.map);
}
