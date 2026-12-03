// @author         fstopienski
// @name           Linked portals
// @category       Portal Info
// @version        0.4.5
// @description    Try to show the linked portals (image, name and link direction) in portal detail view and jump to linked portal on click.  Some details may not be available if the linked portal is not in the current view.

import type { LinkData } from '../core/code/map_renderer';
import type { PortalMarker } from '../core/code/portal_marker';

/** What a linked portal entry keeps as its jQuery data. */
interface LinkInfo {
  guid: string;
  lat: number;
  lng: number;
  length: number;
  direction: 'outgoing' | 'incoming';
}

/** The data of a linked portal shown, as much as is known: nothing for a portal out of range. */
interface LinkedPortalData {
  title?: string;
  image?: string;
}

// the functions that fill an entry, which others may replace: the entry is a jQuery object
type EntryFiller<R> = ($div: JQuery, info: LinkInfo, data: LinkedPortalData) => R;

/** The geodesic lines of core/external/L.Geodesic.js, which @types/leaflet does not know. */
type GeodesicLeaflet = typeof L & { geodesicPolyline(latlngs: L.LatLngExpression[], options?: L.PolylineOptions): L.Polyline };

interface ShowLinkedPortal {
  previewOptions: L.CircleMarkerOptions;
  noimage: boolean;
  imageInTooltip: boolean;
  doubleTapToGo: boolean;
  preview?: L.LayerGroup | null;
  makePortalLinkContent: EntryFiller<void>;
  getPortalLinkTooltip: EntryFiller<string>;
  makePortalLinkInfo: EntryFiller<void>;
  portalDetail(data: { guid: string }): void;
  // handlers of the events of an entry, jQuery events with the entry as `this`
  renderPortalDetails(this: HTMLElement, ev: JQuery.TriggeredEvent): void;
  requestPortalData(this: HTMLElement): void;
  showLinkOnMap(this: HTMLElement, ...args: unknown[]): void;
  showPreview(this: HTMLElement): void;
  removePreview(): void;
}

declare global {
  interface IITCPlugins {
    showLinkedPortal: ShowLinkedPortal;
  }
}

const changelog = [
  {
    version: '0.4.5',
    changes: ['Refactoring: use IITC.portal and IITC.utils APIs instead of legacy globals'],
  },
  { version: '0.4.4', changes: ['Refactoring: update Leaflet API usage'] },
  {
    version: '0.4.3',
    changes: ['Refactoring: fix eslint'],
  },
  {
    version: '0.4.2',
    changes: ['Version upgrade due to a change in the wrapper: plugin icons are now vectorized'],
  },
  {
    version: '0.4.1',
    changes: ['Version upgrade due to a change in the wrapper: added plugin icon'],
  },
];

// use own namespace for plugin
const showLinkedPortal = {} as ShowLinkedPortal;
window.plugin.showLinkedPortal = showLinkedPortal;

showLinkedPortal.previewOptions = {
  color: '#C33',
  opacity: 1,
  weight: 5,
  fill: false,
  dashArray: '1,6',
  radius: 18,
};

showLinkedPortal.noimage = false;
showLinkedPortal.imageInTooltip = true;
showLinkedPortal.doubleTapToGo = true;

showLinkedPortal.makePortalLinkContent = function ($div, info, data) {
  const lengthFull = window.digits(Math.round(info.length)) + 'm';
  const lengthShort = info.length < 100000 ? lengthFull : window.digits(Math.round(info.length / 1000)) + 'km';
  const length = document.createElement('div');
  length.className = 'info';
  length.innerHTML = lengthShort;
  $div.append(length);

  const title = document.createElement('div');
  title.className = 'title';
  title.innerHTML = data.title || 'Go to portal';
  $div.append(title);

  if (data.image) {
    const image = document.createElement('img');
    image.setAttribute('src', IITC.portal.fixImageUrl(data.image));
    image.setAttribute('class', 'minImg');
    // jQuery leaves out an attribute set to undefined or null
    if (data.title !== undefined && data.title !== null) image.setAttribute('alt', data.title);
    $div.append(image);
  }
};

showLinkedPortal.getPortalLinkTooltip = function ($div, info, data) {
  const lengthFull = window.digits(Math.round(info.length)) + 'm';
  const tooltip = document.createElement('div');
  const title = document.createElement('div');
  title.setAttribute('style', 'font-weight:bold');
  title.textContent = data.title || 'Go to portal';
  const direction = document.createElement('div');
  direction.textContent = info.direction === 'outgoing' ? '↴ outgoing link' : '↳ incoming link';
  const length = document.createElement('div');
  length.innerHTML = lengthFull;
  tooltip.append(title, direction, length);
  if (showLinkedPortal.imageInTooltip && data.image) {
    const image = document.createElement('img');
    image.setAttribute('src', IITC.portal.fixImageUrl(data.image));
    image.className = 'minImg';
    tooltip.append(image);
  }
  return tooltip.innerHTML;
};

let lastPortal: string | undefined;
showLinkedPortal.makePortalLinkInfo = function ($div, info, data) {
  if ($div[0].childNodes.length) {
    $div.empty().removeClass('outOfRange');
  } else {
    if (info.guid === lastPortal) {
      $div.addClass('lastportal');
    }
  }
  if (!data.title) {
    $div.addClass('outOfRange');
  }
  // all the arguments, as given: others may pass more to the functions they replace
  /* eslint-disable prefer-rest-params */
  showLinkedPortal.makePortalLinkContent.apply(this, arguments as unknown as Parameters<EntryFiller<void>>);
  IITC.popover.bind($div[0], { html: showLinkedPortal.getPortalLinkTooltip.apply(this, arguments as unknown as Parameters<EntryFiller<string>>) });
  /* eslint-enable prefer-rest-params */
};

showLinkedPortal.portalDetail = function (data) {
  showLinkedPortal.removePreview();

  const portalLinks = IITC.portal.getLinks(data.guid);
  const length = portalLinks.in.length + portalLinks.out.length;

  let c = 1;

  // a jQuery object, for the events of the entries below
  const $showLinkedPortalContainer = $('<div>', { id: 'showLinkedPortal' }).appendTo('.imgpreview');
  if (showLinkedPortal.noimage) {
    $showLinkedPortalContainer.addClass('noimage');
  }

  function renderLinkedPortal(this: 'd' | 'o', linkGuid: string) {
    if (c > 16) return;

    const key = this.toString() as 'd' | 'o'; // passed by Array.prototype.forEach
    const direction = key === 'd' ? 'outgoing' : 'incoming';
    const link: LinkData = window.links[linkGuid].options.data;
    const guid = link[`${key}Guid`];
    const lat = link[`${key}LatE6`] / 1e6;
    const lng = link[`${key}LngE6`] / 1e6;

    const length = new L.LatLng(link.oLatE6 / 1e6, link.oLngE6 / 1e6).distanceTo([link.dLatE6 / 1e6, link.dLngE6 / 1e6]);
    const info: LinkInfo = {
      guid: guid,
      lat: lat,
      lng: lng,
      length: length,
      direction: direction,
    };
    // a jQuery object with the info as its data, as makePortalLinkInfo and the event handlers take it
    const $div = $('<div>')
      .addClass('link link' + c + ' ' + direction)
      .data(info);
    const portal: PortalMarker | undefined = window.portals[guid];
    const data: LinkedPortalData = (portal && portal.options.data) || IITC.portal.details.get(guid) || {};
    showLinkedPortal.makePortalLinkInfo($div, info, data);
    $div.appendTo($showLinkedPortalContainer);

    c++;
  }

  portalLinks.out.forEach(renderLinkedPortal, 'd');
  portalLinks.in.forEach(renderLinkedPortal, 'o');

  if (length > 16) {
    const overflow = document.createElement('div');
    overflow.className = 'overflow';
    overflow.textContent = length - 16 + ' more';
    $showLinkedPortalContainer.append(overflow);
  }

  $showLinkedPortalContainer
    .on('click', '.link:not(".outOfRange")', showLinkedPortal.renderPortalDetails)
    .on('click', '.link.outOfRange', showLinkedPortal.requestPortalData)
    .on('taphold', '.link', showLinkedPortal.showLinkOnMap)
    .on('mouseover', '.link.outOfRange', showLinkedPortal.requestPortalData)
    .on('mouseover', '.link', showLinkedPortal.showPreview)
    .on('mouseout', '.link', showLinkedPortal.removePreview);

  $('.imgpreview').on('taphold', { delay: 1100 }, function () {
    showLinkedPortal.noimage = !showLinkedPortal.noimage;
    $showLinkedPortalContainer.toggleClass('noimage');
  });
};

showLinkedPortal.renderPortalDetails = function (ev) {
  // sourceCapabilities: of Chrome only
  function isTouch(event: PointerEvent & { sourceCapabilities?: { firesTouchEvents: boolean } }) {
    return event.pointerType === 'touch' || (event.sourceCapabilities && event.sourceCapabilities.firesTouchEvents);
  }
  const event = ev.originalEvent as PointerEvent;
  if (showLinkedPortal.doubleTapToGo && isTouch(event) && event.detail !== 2) {
    return;
  }

  showLinkedPortal.removePreview();

  const info = $(this).data() as LinkInfo;

  const position = new L.LatLng(info.lat, info.lng);
  if (!window.map.getBounds().contains(position)) {
    window.map.panInside(position);
  }
  if (window.portals[info.guid]) {
    IITC.portal.display.renderDetails(info.guid);
  } else {
    IITC.portal.zoomToAndShow(info.guid, position);
  }
};

showLinkedPortal.requestPortalData = function () {
  const $element = $(this);
  const info = $element.data() as LinkInfo;
  IITC.portal.details.request(info.guid).done(function (data) {
    showLinkedPortal.makePortalLinkInfo($element, info, data);
    // update tooltip
    const tooltipId = $element.attr('aria-describedby');
    if (tooltipId) {
      const tooltip = document.getElementById(tooltipId);
      if (tooltip) tooltip.innerHTML = showLinkedPortal.getPortalLinkTooltip($element, info, data);
    }
  });
};

showLinkedPortal.showLinkOnMap = function () {
  // close portal info in order to preview link on map
  if (IITC.utils.isSmartphone()) {
    window.show('map');
  }
  if (!showLinkedPortal.preview) {
    // eslint-disable-next-line prefer-rest-params -- all the arguments, as given
    showLinkedPortal.showPreview.apply(this, arguments as unknown as []);
  }

  const info = $(this).data() as LinkInfo;
  const position = new L.LatLng(info.lat, info.lng);
  if (!window.map.getBounds().contains(position)) {
    const targetBounds: L.LatLngBoundsLiteral = [position, window.portals[window.selectedPortal!].getLatLng()] as never;
    window.map.fitBounds(targetBounds, { padding: [15, 15], maxZoom: window.map.getZoom() });
  }
};

showLinkedPortal.showPreview = function () {
  showLinkedPortal.removePreview();

  const info = $(this).data() as LinkInfo;
  const remote = new L.LatLng(info.lat, info.lng);
  // the links listed are those of the portal selected
  const local: L.LatLng = window.portals[window.selectedPortal!].getLatLng();

  showLinkedPortal.preview = new L.LayerGroup().addTo(window.map);

  L.circleMarker(remote, showLinkedPortal.previewOptions).addTo(showLinkedPortal.preview);

  (L as GeodesicLeaflet).geodesicPolyline([local, remote], showLinkedPortal.previewOptions).addTo(showLinkedPortal.preview);
};

showLinkedPortal.removePreview = function () {
  if (showLinkedPortal.preview) {
    showLinkedPortal.preview.remove();
  }
  showLinkedPortal.preview = null;
};

function setup() {
  window.addHook('portalSelected', function (data: { selectedPortalGuid: string; unselectedPortalGuid: string }) {
    const sel = data.selectedPortalGuid;
    const unsel = data.unselectedPortalGuid;
    lastPortal = sel !== unsel ? unsel : lastPortal;
  });

  window.addHook('portalDetailsUpdated', showLinkedPortal.portalDetail);
  const style = document.createElement('style');
  style.type = 'text/css';
  style.textContent = '@include_string:linked-portals-show.css@';
  document.head.append(style);
}
