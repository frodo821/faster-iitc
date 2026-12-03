// @author         morph
// @name           Wayfarer portal submission range
// @category       Layer
// @version        0.2.0
// @description    Add a 20m range around portals and drawn markers, to aid Wayfarer portals submissions

import type { PortalMarker } from '../core/code/portal_marker';

interface WayfarerRange {
  (): void;
  portalLayers: Record<string, L.Circle>;
  markerLayers: Record<string, L.Circle>;
  MIN_MAP_ZOOM: number;
  CIRCLE_OPTIONS: L.CircleMarkerOptions;
  RANGE_METERS: number;
  wayfarerLayerHolderGroup: L.LayerGroup;
  wayfarerCircleHolderGroup: L.LayerGroup;
  portalAdded(data: { portal: PortalMarker }): void;
  removePortal(guid: string): void;
  removeMarker(layerId: number | string): void;
  draw(guid: string): void;
  drawMarker(layerId: number): void;
  setupWayfarerForMarker(marker: L.Marker): void;
  showOrHide(): void;
}

declare global {
  interface IITCPlugins {
    wayfarerrange: WayfarerRange;
  }
}

const changelog = [
  {
    version: '0.2.0',
    changes: ['Hook into draw-tools to show ranges for drawn markers'],
  },
  {
    version: '0.1.0',
    changes: ['Initial release (code heavily based on zaprange)'],
  },
];

// use own namespace for plugin
window.plugin.wayfarerrange = function () {} as WayfarerRange;
window.plugin.wayfarerrange.portalLayers = {};
window.plugin.wayfarerrange.markerLayers = {};
window.plugin.wayfarerrange.MIN_MAP_ZOOM = 16;

window.plugin.wayfarerrange.CIRCLE_OPTIONS = {
  color: 'orange',
  opacity: 0.7,
  fillColor: 'orange',
  fillOpacity: 0.4,
  weight: 1,
  interactive: false,
  dashArray: [10, 6],
};
window.plugin.wayfarerrange.RANGE_METERS = 20; // submitting a portal closer than 20m to another one, wont make it appear on the map

window.plugin.wayfarerrange.portalAdded = function (data) {
  data.portal.on('add', function (this: PortalMarker) {
    // @ts-expect-error -- draw takes the guid only; the team is a leftover of zaprange
    window.plugin.wayfarerrange.draw(this.options.guid, this.options.team);
  });

  data.portal.on('remove', function (this: PortalMarker) {
    window.plugin.wayfarerrange.removePortal(this.options.guid);
  });
};

window.plugin.wayfarerrange.removePortal = function (guid) {
  const previousLayer = window.plugin.wayfarerrange.portalLayers[guid];
  if (previousLayer) {
    window.plugin.wayfarerrange.wayfarerCircleHolderGroup.removeLayer(previousLayer);
    delete window.plugin.wayfarerrange.portalLayers[guid];
  }
};

window.plugin.wayfarerrange.removeMarker = function (layerId) {
  const previousLayer = window.plugin.wayfarerrange.markerLayers[layerId];
  if (previousLayer) {
    window.plugin.wayfarerrange.wayfarerCircleHolderGroup.removeLayer(previousLayer);
    delete window.plugin.wayfarerrange.markerLayers[layerId];
  }
};

window.plugin.wayfarerrange.draw = function (guid) {
  const d: PortalMarker = window.portals[guid];
  const coo = d.getLatLng();
  const latlng = new L.LatLng(coo.lat, coo.lng); // L.LatLng is deprecated, but used by portal.getLatLng()

  const circle = new L.Circle(latlng, window.plugin.wayfarerrange.RANGE_METERS, window.plugin.wayfarerrange.CIRCLE_OPTIONS as L.CircleOptions);

  circle.addTo(window.plugin.wayfarerrange.wayfarerCircleHolderGroup);
  window.plugin.wayfarerrange.portalLayers[guid] = circle;
};

window.plugin.wayfarerrange.drawMarker = function (layerId) {
  // Use the marker's internal Leaflet ID to retrieve it
  const marker = window.plugin.drawTools.drawnItems.getLayer(layerId) as L.Marker | undefined;
  if (!marker) {
    return;
  }

  const latlng = marker.getLatLng();

  const circle = new L.Circle(latlng, window.plugin.wayfarerrange.RANGE_METERS, window.plugin.wayfarerrange.CIRCLE_OPTIONS as L.CircleOptions);

  circle.addTo(window.plugin.wayfarerrange.wayfarerCircleHolderGroup);
  window.plugin.wayfarerrange.markerLayers[layerId] = circle;
};

window.plugin.wayfarerrange.setupWayfarerForMarker = function (marker) {
  const layerId = L.stamp(marker); // L.stamp gets the unique Leaflet ID for a layer
  window.plugin.wayfarerrange.drawMarker(layerId);

  // Set up a listener to remove the circle when the marker is deleted
  marker.on('remove', function () {
    window.plugin.wayfarerrange.removeMarker(layerId);
  });

  // Set up listener for real-time circle updates during drag
  marker.on('drag', function (this: L.Marker) {
    const circle = window.plugin.wayfarerrange.markerLayers[layerId];
    if (circle) {
      circle.setLatLng(this.getLatLng());
    }
  });
};

window.plugin.wayfarerrange.showOrHide = function () {
  // the labels of the layer chooser naming the layer, as jQuery's 'span:contains("…")' and .parent('label') found them
  const labels = function (name: string) {
    const found = new Set<Element>();
    for (const span of document.querySelectorAll('.leaflet-control-layers-list span')) {
      const label = span.parentElement;
      if (span.textContent!.includes(name) && label?.matches('label')) found.add(label);
    }
    return found;
  };

  if (window.map.getZoom() >= window.plugin.wayfarerrange.MIN_MAP_ZOOM) {
    // show the layer
    if (!window.plugin.wayfarerrange.wayfarerLayerHolderGroup.hasLayer(window.plugin.wayfarerrange.wayfarerCircleHolderGroup)) {
      window.plugin.wayfarerrange.wayfarerLayerHolderGroup.addLayer(window.plugin.wayfarerrange.wayfarerCircleHolderGroup);
      for (const label of labels('Wayfarer range')) {
        label.classList.remove('disabled');
        label.removeAttribute('data-popover');
      }
    }
  } else {
    // hide the layer
    if (window.plugin.wayfarerrange.wayfarerLayerHolderGroup.hasLayer(window.plugin.wayfarerrange.wayfarerCircleHolderGroup)) {
      window.plugin.wayfarerrange.wayfarerLayerHolderGroup.removeLayer(window.plugin.wayfarerrange.wayfarerCircleHolderGroup);
      for (const label of labels('Wayfarer range')) {
        label.classList.add('disabled');
        label.setAttribute('data-popover', 'Zoom in to show those.');
      }
    }
  }
};

const setup = function () {
  // this layer is added to the layer chooser, to be toggled on/off
  window.plugin.wayfarerrange.wayfarerLayerHolderGroup = new L.LayerGroup();
  window.layerChooser.addOverlay(window.plugin.wayfarerrange.wayfarerLayerHolderGroup, 'Wayfarer range');

  // this layer is added into the above layer, and removed from it when we zoom out too far
  window.plugin.wayfarerrange.wayfarerCircleHolderGroup = new L.LayerGroup();
  window.plugin.wayfarerrange.wayfarerLayerHolderGroup.addLayer(window.plugin.wayfarerrange.wayfarerCircleHolderGroup);

  // --- Event Hooks ---

  // Hook for when portals are added to the map
  window.addHook('portalAdded', window.plugin.wayfarerrange.portalAdded);

  // Hook for zoom level changes to show/hide the layer
  window.map.on('zoomend', window.plugin.wayfarerrange.showOrHide);

  // Hook for draw-tools plugin events
  if (window.plugin.drawTools) {
    // Sync function that only updates changed markers
    const syncDrawnMarkers = function (forceRecreate = false) {
      const currentMarkers = new Set<number>();

      // Collect all current marker IDs
      window.plugin.drawTools.drawnItems.eachLayer(function (layer: L.Layer) {
        if (layer instanceof L.Marker) {
          const layerId = L.stamp(layer);
          currentMarkers.add(layerId);

          // Add circle if not already present, or force recreate
          if (!window.plugin.wayfarerrange.markerLayers[layerId] || forceRecreate) {
            if (forceRecreate) {
              window.plugin.wayfarerrange.removeMarker(layerId);
            }
            window.plugin.wayfarerrange.setupWayfarerForMarker(layer);
          }
        }
      });

      // Remove circles for markers that no longer exist
      for (const layerId in window.plugin.wayfarerrange.markerLayers) {
        if (!currentMarkers.has(parseInt(layerId))) {
          window.plugin.wayfarerrange.removeMarker(layerId);
        }
      }
    };

    window.addHook('pluginDrawTools', function (e: { event: string; layer?: L.Layer }) {
      switch (e.event) {
        case 'layerCreated':
          // A new marker was drawn, add a circle just for it.
          if (e.layer instanceof L.Marker) {
            window.plugin.wayfarerrange.setupWayfarerForMarker(e.layer);
          }
          break;
        case 'layersEdited':
          // Handled by direct draw:edited event listener above
          break;
        case 'layersSnappedToPortals':
          // When markers are snapped to portals, force recreate all circles
          syncDrawnMarkers(true);
          break;
        case 'import':
        case 'layersDeleted':
        case 'clear':
          // Sync only updates what's changed
          syncDrawnMarkers();
          break;
      }
    });

    // Initial sync for any markers that were loaded before this plugin.
    syncDrawnMarkers();
  }

  // --- Initial State ---
  // Set the initial visibility of the layer based on the current zoom.
  window.plugin.wayfarerrange.showOrHide();
};
