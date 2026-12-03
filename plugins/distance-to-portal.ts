// @author         jonatkins
// @name           Distance to portal
// @category       Portal Info
// @version        0.2.4
// @description    Allows your current location to be set manually, then shows the distance to the selected portal. Useful when managing portal keys.

import type { PortalMarker } from '../core/code/portal_marker';

/** A LatLng with the methods plugins/external/LatLng_Bearings.js adds to them. */
interface BearingLatLng extends L.LatLng {
  bearingTo(other: L.LatLng): number;
  bearingWordTo(other: L.LatLng): string;
}

interface DistanceToPortal {
  (): void;
  currentLoc: BearingLatLng | null;
  currentLocMarker: L.Marker | null;
  addDistance(): void;
  formatDistance(dist: number): string;
  updateDistance(): void;
  setLocation(): void;
  setupPortalsList(): void;
  setup(): void;
}

/** A column of the portals list (plugins/portals-list.js), as this plugin adds one. */
interface PortalsListField {
  title: string;
  value(portal: PortalMarker): number;
  format(cell: HTMLTableCellElement, portal: PortalMarker, value: number): void;
}

declare global {
  interface IITCPlugins {
    distanceToPortal: DistanceToPortal;
  }
}

const changelog = [
  { version: '0.2.4', changes: ['Refactoring: update Leaflet API usage'] },
  {
    version: '0.2.3',
    changes: ['Refactoring: fix eslint'],
  },
  {
    version: '0.2.2',
    changes: ['Version upgrade due to a change in the wrapper: plugin icons are now vectorized'],
  },
  {
    version: '0.2.1',
    changes: ['Version upgrade due to a change in the wrapper: added plugin icon'],
  },
];

// use own namespace for plugin
window.plugin.distanceToPortal = function () {} as DistanceToPortal;

window.plugin.distanceToPortal.addDistance = function () {
  const div = document.createElement('div');
  div.id = 'portal-distance';
  div.title = 'Double-click to set/change current location';
  div.addEventListener('dblclick', window.plugin.distanceToPortal.setLocation);

  document.getElementById('resodetails')?.after(div);

  window.plugin.distanceToPortal.updateDistance();
};

window.plugin.distanceToPortal.formatDistance = function (dist) {
  if (dist >= 10000) {
    return Math.round(dist / 1000) + 'km';
  } else if (dist >= 1000) {
    return Math.round(dist / 100) / 10 + 'km';
  } else {
    return Math.round(dist) + 'm';
  }
};

window.plugin.distanceToPortal.updateDistance = function () {
  if (!(window.selectedPortal && window.portals[window.selectedPortal])) return;
  const portal: PortalMarker = window.portals[window.selectedPortal];

  const ll = portal.getLatLng();
  const display = document.getElementById('portal-distance');

  if (window.plugin.distanceToPortal.currentLoc) {
    const dist = window.plugin.distanceToPortal.formatDistance(window.plugin.distanceToPortal.currentLoc.distanceTo(ll));

    const bearing = window.plugin.distanceToPortal.currentLoc.bearingTo(ll);
    const bearingWord = window.plugin.distanceToPortal.currentLoc.bearingWordTo(ll);

    if (display) {
      const arrow = document.createElement('span');
      arrow.className = 'portal-distance-bearing';
      arrow.style.transform = 'rotate(' + bearing + 'deg)';
      display.textContent = 'Distance: ' + dist + ' ';
      display.append(arrow, ' ' + window.zeroPad(bearing, 3) + '° ' + bearingWord);
    }
  } else if (display) {
    display.textContent = 'Location not set';
  }
};

window.plugin.distanceToPortal.setLocation = function () {
  if (window.plugin.distanceToPortal.currentLocMarker) {
    window.map.removeLayer(window.plugin.distanceToPortal.currentLocMarker);
    window.plugin.distanceToPortal.currentLocMarker = null;
    return;
  }

  if (!window.plugin.distanceToPortal.currentLoc) {
    window.plugin.distanceToPortal.currentLoc = window.map.getCenter() as BearingLatLng;
  }

  window.plugin.distanceToPortal.currentLocMarker = new L.Marker(window.plugin.distanceToPortal.currentLoc!, {
    icon: new L.DivIcon.ColoredSvg('#444'),
    draggable: true,
  });
  if (!IITC.utils.isTouchDevice()) window.plugin.distanceToPortal.currentLocMarker.bindTooltip('Drag to change current location');

  window.plugin.distanceToPortal.currentLocMarker.on('drag', function () {
    window.plugin.distanceToPortal.currentLoc = window.plugin.distanceToPortal.currentLocMarker!.getLatLng() as BearingLatLng;

    localStorage['plugin-distance-to-portal'] = JSON.stringify({
      lat: window.plugin.distanceToPortal.currentLoc.lat,
      lng: window.plugin.distanceToPortal.currentLoc.lng,
    });

    if (window.selectedPortal) window.plugin.distanceToPortal.updateDistance();
  });

  window.map.addLayer(window.plugin.distanceToPortal.currentLocMarker);
};

window.plugin.distanceToPortal.setupPortalsList = function () {
  (window.plugin.portalslist.fields as PortalsListField[]).push({
    title: 'Dist',
    value: function (portal) {
      if (window.plugin.distanceToPortal.currentLoc) return window.plugin.distanceToPortal.currentLoc.distanceTo(portal.getLatLng());
      else return 0;
    },
    format: function (cell, portal, dist) {
      cell.classList.add('alignR');
      cell.textContent = dist ? window.plugin.distanceToPortal.formatDistance(dist) : '-';
    },
  });
};

window.plugin.distanceToPortal.setup = function () {
  // https://github.com/gregallensworth/Leaflet/
  '@include_raw:external/LatLng_Bearings.js@';

  try {
    window.plugin.distanceToPortal.currentLoc = L.latLng(JSON.parse(localStorage['plugin-distance-to-portal'])) as BearingLatLng;
  } catch {
    window.plugin.distanceToPortal.currentLoc = null;
  }

  window.plugin.distanceToPortal.currentLocMarker = null;

  const style = document.createElement('style');
  style.type = 'text/css';
  style.textContent = '@include_string:distance-to-portal.css@';
  document.head.append(style);

  window.addHook('portalDetailsUpdated', window.plugin.distanceToPortal.addDistance);

  // portals list may not be installed
  if ((window.plugin as Partial<IITCPlugins>).portalslist) {
    window.plugin.distanceToPortal.setupPortalsList();
  }
};

const setup = window.plugin.distanceToPortal.setup;
