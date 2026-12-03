// @author         johnd0e
// @name           Hide portal levels
// @category       Layer
// @version        0.1.4
// @description    Replace all levels with single layerChooser's entry; reverting on longclick

import type { LayerInfo, LayersControlInteractionEvent } from '../core/code/layerchooser';

interface HideLevels {
  /** the overlays of the levels to put under one entry */
  layerFilterRegexp: RegExp;
  initCollapsed: boolean;
  /** the one overlay, from setup on */
  portals: L.LayerGroup;
  /** puts the overlays of the levels under one entry; `set` takes its state from them */
  collapse(set?: string): void;
  /** shows the overlays of the levels again */
  expand(): void;
}

declare global {
  interface IITCPlugins {
    hideLevels: HideLevels;
  }
}

// the internals of Leaflet the plugin reaches
type LayerInternals = L.Layer & { _map?: L.Map };
type LayerGroupInternals = L.LayerGroup & { _map?: L.Map; _layers: Record<number, L.Layer> };

const changelog = [
  { version: '0.1.4', changes: ['Refactoring: update Leaflet API usage'] },
  {
    version: '0.1.3',
    changes: ['Refactoring: fix eslint'],
  },
  {
    version: '0.1.2',
    changes: ['Version upgrade due to a change in the wrapper: plugin icons are now vectorized'],
  },
  {
    version: '0.1.1',
    changes: ['FIX: Hide only portal layers'],
  },
  {
    version: '0.1.0',
    changes: ['Initial version'],
  },
];

// use own namespace for plugin
const hideLevels = {} as HideLevels;
window.plugin.hideLevels = hideLevels;

hideLevels.layerFilterRegexp = new RegExp(/Level \d* Portals/);
hideLevels.initCollapsed = true;

function setup() {
  const ctrl = window.layerChooser;

  hideLevels.portals = new L.LayerGroup();

  const levels = ctrl._layers.filter(function (data: LayerInfo) {
    return data.overlay && (data.name === 'Unclaimed/Placeholder Portals' || data.name.match(hideLevels.layerFilterRegexp));
  });
  hideLevels.collapse = function (set) {
    let allDisabled = true;
    levels.forEach(function (data) {
      allDisabled = allDisabled && !(data.layer as LayerInternals)._map;
      ctrl.removeLayer(data.layer, { keepOnMap: true });
      hideLevels.portals.addLayer(data.layer);
    });
    ctrl.addOverlay(
      hideLevels.portals,
      'Portals',
      L.extend(
        {
          sortPriority: -1000,
        },
        set && {
          enable: !allDisabled,
        }
      )
    );

    const onMap = window.map.hasLayer(hideLevels.portals);
    levels.forEach(function (data) {
      if (onMap) {
        data.layer.addTo(window.map);
      } else {
        data.layer.remove();
      }
    });
  };

  hideLevels.expand = function () {
    const enable = !!(hideLevels.portals as LayerGroupInternals)._map;
    levels.forEach(function (data) {
      ctrl.addOverlay(data.layer, data.name, { enable: enable });
    });
    (hideLevels.portals as LayerGroupInternals)._layers = {};
    ctrl.removeLayer(hideLevels.portals);
  };

  levels.forEach(function (data) {
    data.layer.on('longclick', function (e) {
      // collapse
      (e as unknown as LayersControlInteractionEvent).preventDefault();
      hideLevels.collapse('set');
    });
  });

  hideLevels.portals.on('longclick', function (e) {
    // expand
    (e as unknown as LayersControlInteractionEvent).preventDefault();
    hideLevels.expand();
  });

  if (hideLevels.initCollapsed) {
    hideLevels.collapse();
  }
}
