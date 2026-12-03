// @author         ZasoGD
// @name           Zaprange
// @category       Layer
// @version        0.1.9
// @description    Shows the maximum range of attack by the portals.

import type { PortalMarker } from '../core/code/portal_marker';

interface Zaprange {
  (): void;
  zapLayers: Record<string, L.Circle>;
  MIN_MAP_ZOOM: number;
  zapLayerEnlHolderGroup: L.LayerGroup;
  zapLayerResHolderGroup: L.LayerGroup;
  zapCircleEnlHolderGroup: L.LayerGroup;
  zapCircleResHolderGroup: L.LayerGroup;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- the data of the portal before the update
  portalAdded(data: { portal: PortalMarker; previousData?: any }): void;
  remove(guid: string, faction: number): void;
  draw(guid: string, faction: number): void;
  showOrHide(): void;
}

declare global {
  interface IITCPlugins {
    zaprange: Zaprange;
  }
}

const changelog = [
  { version: '0.1.9', changes: ['Fix range circle not updating when portals change'] },
  {
    version: '0.1.8',
    changes: ['Refactoring: fix eslint'],
  },
  {
    version: '0.1.7',
    changes: ['Version upgrade due to a change in the wrapper: plugin icons are now vectorized'],
  },
  {
    version: '0.1.6',
    changes: ['Version upgrade due to a change in the wrapper: added plugin icon'],
  },
];

// use own namespace for plugin
window.plugin.zaprange = function () {} as Zaprange;
window.plugin.zaprange.zapLayers = {};
window.plugin.zaprange.MIN_MAP_ZOOM = 16;

window.plugin.zaprange.portalAdded = function (data) {
  // this is an update and not a new marker
  if (data.previousData) {
    const guid = data.portal.options.guid;
    if (window.plugin.zaprange.zapLayers[guid]) {
      window.plugin.zaprange.remove(guid, data.portal.options.team);
      window.plugin.zaprange.draw(guid, data.portal.options.team);
    }
    return;
  }

  data.portal.on('add', function (this: PortalMarker) {
    window.plugin.zaprange.draw(this.options.guid, this.options.team);
  });

  data.portal.on('remove', function (this: PortalMarker) {
    window.plugin.zaprange.remove(this.options.guid, this.options.team);
  });
};

window.plugin.zaprange.remove = function (guid, faction) {
  const previousLayer = window.plugin.zaprange.zapLayers[guid];
  if (previousLayer) {
    if (faction === window.TEAM_ENL) {
      window.plugin.zaprange.zapCircleEnlHolderGroup.removeLayer(previousLayer);
    } else {
      window.plugin.zaprange.zapCircleResHolderGroup.removeLayer(previousLayer);
    }
    delete window.plugin.zaprange.zapLayers[guid];
  }
};

window.plugin.zaprange.draw = function (guid, faction) {
  const d: PortalMarker = window.portals[guid];

  if (faction !== window.TEAM_NONE) {
    const coo = d.getLatLng();
    const latlng = new L.LatLng(coo.lat, coo.lng);
    const portalLevel = d.options.level;
    const optCircle = { color: 'red', opacity: 0.7, fillColor: 'red', fillOpacity: 0.1, weight: 1, interactive: false, dashArray: [10, 6] } as L.CircleOptions; // the radius is given apart
    const range = 5 * portalLevel + 35;

    const circle = new L.Circle(latlng, range, optCircle);

    if (faction === window.TEAM_ENL) {
      circle.addTo(window.plugin.zaprange.zapCircleEnlHolderGroup);
    } else {
      circle.addTo(window.plugin.zaprange.zapCircleResHolderGroup);
    }
    window.plugin.zaprange.zapLayers[guid] = circle;
  }
};

window.plugin.zaprange.showOrHide = function () {
  // the labels of the layer chooser naming the layer, as jQuery's 'span:contains("…")' and .parent('label') found them
  const labels = function (name: string) {
    const found = new Set<HTMLLabelElement>();
    for (const span of document.querySelectorAll('.leaflet-control-layers-list span')) {
      const label = span.parentElement;
      if (span.textContent!.includes(name) && label instanceof HTMLLabelElement) found.add(label);
    }
    return found;
  };
  const enable = function (name: string) {
    for (const label of labels(name)) {
      label.classList.remove('disabled');
      label.removeAttribute('data-popover');
    }
  };
  const disable = function (name: string) {
    for (const label of labels(name)) {
      label.classList.add('disabled');
      label.setAttribute('data-popover', 'Zoom in to show those.');
    }
  };

  if (window.map.getZoom() >= window.plugin.zaprange.MIN_MAP_ZOOM) {
    // show the layer
    if (!window.plugin.zaprange.zapLayerEnlHolderGroup.hasLayer(window.plugin.zaprange.zapCircleEnlHolderGroup)) {
      window.plugin.zaprange.zapLayerEnlHolderGroup.addLayer(window.plugin.zaprange.zapCircleEnlHolderGroup);
      enable('Zaprange Enlightened');
    }
    if (!window.plugin.zaprange.zapLayerResHolderGroup.hasLayer(window.plugin.zaprange.zapCircleResHolderGroup)) {
      window.plugin.zaprange.zapLayerResHolderGroup.addLayer(window.plugin.zaprange.zapCircleResHolderGroup);
      enable('Zaprange Resistance');
    }
  } else {
    // hide the layer
    if (window.plugin.zaprange.zapLayerEnlHolderGroup.hasLayer(window.plugin.zaprange.zapCircleEnlHolderGroup)) {
      window.plugin.zaprange.zapLayerEnlHolderGroup.removeLayer(window.plugin.zaprange.zapCircleEnlHolderGroup);
      disable('Zaprange Enlightened');
    }
    if (window.plugin.zaprange.zapLayerResHolderGroup.hasLayer(window.plugin.zaprange.zapCircleResHolderGroup)) {
      window.plugin.zaprange.zapLayerResHolderGroup.removeLayer(window.plugin.zaprange.zapCircleResHolderGroup);
      disable('Zaprange Resistance');
    }
  }
};

const setup = function () {
  // this layer is added to the layer chooser, to be toggled on/off
  window.plugin.zaprange.zapLayerEnlHolderGroup = new L.LayerGroup();
  window.plugin.zaprange.zapLayerResHolderGroup = new L.LayerGroup();

  // this layer is added into the above layer, and removed from it when we zoom out too far
  window.plugin.zaprange.zapCircleEnlHolderGroup = new L.LayerGroup();
  window.plugin.zaprange.zapCircleResHolderGroup = new L.LayerGroup();

  window.plugin.zaprange.zapLayerEnlHolderGroup.addLayer(window.plugin.zaprange.zapCircleEnlHolderGroup);
  window.plugin.zaprange.zapLayerResHolderGroup.addLayer(window.plugin.zaprange.zapCircleResHolderGroup);

  // to avoid any favouritism, we'll put the player's own faction layer first
  if (window.PLAYER.team === 'RESISTANCE') {
    window.layerChooser.addOverlay(window.plugin.zaprange.zapLayerResHolderGroup, 'Zaprange Resistance');
    window.layerChooser.addOverlay(window.plugin.zaprange.zapLayerEnlHolderGroup, 'Zaprange Enlightened');
  } else {
    window.layerChooser.addOverlay(window.plugin.zaprange.zapLayerEnlHolderGroup, 'Zaprange Enlightened');
    window.layerChooser.addOverlay(window.plugin.zaprange.zapLayerResHolderGroup, 'Zaprange Resistance');
  }

  window.addHook('portalAdded', window.plugin.zaprange.portalAdded);

  window.map.on('zoomend', window.plugin.zaprange.showOrHide);

  window.plugin.zaprange.showOrHide();
};
