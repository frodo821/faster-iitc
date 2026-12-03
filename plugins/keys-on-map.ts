// @author         xelio
// @name           Keys on map
// @category       Layer
// @version        0.3.5
// @description    Show the manually entered key counts from the 'keys' plugin on the map.

import type { PortalMarker } from '../core/code/portal_marker';

interface KeysOnMap {
  (): void;
  /** the key markers, by portal guid */
  keyLayers: Record<string, L.Marker>;
  /** the layer of the key markers, from setup on */
  keyLayerGroup: L.LayerGroup;
  messageShown?: boolean;
  portalAdded(data: { portal: PortalMarker }): void;
  keyUpdate(data: { guid: string }): void;
  refreshAllKeys(): void;
  renderKey(guid: string, latLng: L.LatLng): void;
  removeKey(guid: string): void;
  disableMessage(): void;
  setupCSS(): void;
  setupLayer(): void;
}

declare global {
  interface IITCPlugins {
    keysOnMap: KeysOnMap;
  }
}

const changelog = [
  { version: '0.3.5', changes: ['Refactoring: update Leaflet API usage'] },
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
window.plugin.keysOnMap = function () {} as KeysOnMap;

window.plugin.keysOnMap.keyLayers = {};

// Use portal add and remove event to control render of keys
window.plugin.keysOnMap.portalAdded = function (data) {
  // Disable if Plugin Keys is not there
  if (!window.plugin.keys) {
    window.plugin.keysOnMap.disableMessage();
    return;
  }

  data.portal.on('add', function (this: PortalMarker) {
    window.plugin.keysOnMap.renderKey(this.options.guid, this.getLatLng());
  });

  data.portal.on('remove', function (this: PortalMarker) {
    window.plugin.keysOnMap.removeKey(this.options.guid);
  });
};

window.plugin.keysOnMap.keyUpdate = function (data) {
  // Disable if Plugin Keys is not there
  if (!window.plugin.keys) {
    window.plugin.keysOnMap.disableMessage();
    return;
  }
  const portal: PortalMarker | undefined = window.portals[data.guid];
  if (!portal) return;
  const latLng = portal.getLatLng();

  window.plugin.keysOnMap.renderKey(data.guid, latLng);
};

window.plugin.keysOnMap.refreshAllKeys = function () {
  window.plugin.keysOnMap.keyLayerGroup.clearLayers();
  for (const key in window.plugin.keys.keys) {
    window.plugin.keysOnMap.keyUpdate({ guid: key });
  }
};

window.plugin.keysOnMap.renderKey = function (guid, latLng) {
  window.plugin.keysOnMap.removeKey(guid);

  const keyCount = window.plugin.keys.keys[guid];
  if (keyCount > 0) {
    const key = new L.Marker(latLng, {
      icon: new L.DivIcon({
        className: 'plugin-keys-on-map-key',
        iconAnchor: [6, 7],
        iconSize: [12, 10],
        html: String(keyCount),
      }),
      guid: guid,
      interactive: false,
    } as L.MarkerOptions);

    window.plugin.keysOnMap.keyLayers[guid] = key;
    key.addTo(window.plugin.keysOnMap.keyLayerGroup);
  }
};

window.plugin.keysOnMap.removeKey = function (guid) {
  const previousLayer = window.plugin.keysOnMap.keyLayers[guid];
  if (previousLayer) {
    window.plugin.keysOnMap.keyLayerGroup.removeLayer(previousLayer);
    delete window.plugin.keysOnMap.keyLayers[guid];
  }
};

window.plugin.keysOnMap.disableMessage = function () {
  if (!window.plugin.keysOnMap.messageShown) {
    alert('Plugin "Keys On Map" need plugin "Keys" to run!');
    window.plugin.keysOnMap.messageShown = true;
  }
};

window.plugin.keysOnMap.setupCSS = function () {
  const style = document.createElement('style');
  style.type = 'text/css';
  style.textContent =
    '.plugin-keys-on-map-key {\
            font-size: 10px;\
            color: #FFFFBB;\
            font-family: monospace;\
            text-align: center;\
            text-shadow: 0 0 1px black, 0 0 1em black, 0 0 0.2em black;\
            pointer-events: none;\
            -webkit-text-size-adjust:none;\
          }';
  document.head.append(style);
};

window.plugin.keysOnMap.setupLayer = function () {
  window.plugin.keysOnMap.keyLayerGroup = new L.LayerGroup();
  window.layerChooser.addOverlay(window.plugin.keysOnMap.keyLayerGroup, 'Keys', { default: false });
};

const setup = function () {
  window.plugin.keysOnMap.setupCSS();
  window.plugin.keysOnMap.setupLayer();

  window.addHook('portalAdded', window.plugin.keysOnMap.portalAdded);
  window.addHook('pluginKeysUpdateKey', window.plugin.keysOnMap.keyUpdate);
  window.addHook('pluginKeysRefreshAll', window.plugin.keysOnMap.refreshAllKeys);
};
