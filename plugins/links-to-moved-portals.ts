// @author         screach
// @name           Links to moved portals
// @category       Layer
// @version        0.1.3
// @description    Show links to portals with different location data

import type { LinkData, LinkLayer } from '../core/code/map_renderer';
import type { PortalMarker } from '../core/code/portal_marker';

interface LinksToMovedPortals {
  /** the style of the links drawn */
  styles: L.PolylineOptions;
  /** the layer of the links drawn, from setup on */
  linkLayer: L.FeatureGroup;
  /** set while the layer is off the map */
  disabled?: boolean;
  portalLoaded: (data: { guid: string }) => void;
  onLinkRemoved: (data: { link: LinkLayer }) => void;
  addLink: (link: LinkLayer) => void;
  checkAllLinks: () => void;
}

declare global {
  interface IITCPlugins {
    linksToMovedPortals: LinksToMovedPortals;
  }
}

// the factory of geodesic lines, by the Leaflet.Geodesic of core
type GeodesicLeaflet = { geodesicPolyline(latlngs: L.LatLngExpression[], options: L.PolylineOptions & { guid: string }): L.Polyline };

const changelog = [
  {
    version: '0.1.3',
    changes: ['Refactoring: use IITC.portal API instead of legacy globals'],
  },
  { version: '0.1.2', changes: ['Refactoring: update Leaflet API usage'] },
  {
    version: '0.1.1',
    changes: ['Version upgrade due to a change in the wrapper: plugin icons are now vectorized'],
  },
];

// use own namespace for plugin
const plugin = {} as LinksToMovedPortals;
window.plugin.linksToMovedPortals = plugin;

// exposed objects
plugin.styles = {
  color: '#F00',
  opacity: 1,
  weight: 3,
  interactive: false,
  dashArray: '4,4',
};

const toLatLng = (latE6: number, lngE6: number) => {
  return new L.LatLng(latE6 / 1e6, lngE6 / 1e6);
};

const getDLatLng = (linkData: LinkData) => {
  return toLatLng(linkData.dLatE6, linkData.dLngE6);
};

const getOLatLng = (linkData: LinkData) => {
  return toLatLng(linkData.oLatE6, linkData.oLngE6);
};

const getPortalLatLng = (portal: PortalMarker | undefined) => {
  return portal && toLatLng(portal.options.data.latE6, portal.options.data.lngE6);
};

const addLinks = (linkGuids: string[]) => {
  linkGuids.map((lGuid): LinkLayer => window.links[lGuid]).forEach(plugin.addLink);
};

const findLayer = (lguid: string) => {
  return plugin.linkLayer.getLayers().find((l) => (l as L.Polyline & { options: { guid?: string } }).options.guid === lguid);
};

plugin.portalLoaded = (data) => {
  if (!plugin.disabled) {
    const portalLinks = IITC.portal.getLinks(data.guid);
    addLinks([...portalLinks.in, ...portalLinks.out]);
  }
};

plugin.onLinkRemoved = (data) => {
  if (!plugin.disabled) {
    const layer = findLayer(data.link.options.guid);
    if (layer) {
      layer.remove();
    }
  }
};

plugin.addLink = (link) => {
  if (!plugin.disabled && !findLayer(link.options.guid)) {
    const linkData = link.options.data;
    const origin = getPortalLatLng(window.portals[linkData.oGuid]);
    const destination = getPortalLatLng(window.portals[linkData.dGuid]);
    if ((origin && !origin.equals(getOLatLng(linkData))) || (destination && !destination.equals(getDLatLng(linkData)))) {
      const poly = (L as unknown as GeodesicLeaflet).geodesicPolyline(
        link.getLatLngs() as L.LatLng[],
        Object.assign({}, plugin.styles, { guid: link.options.guid })
      );
      poly.addTo(plugin.linkLayer);
    }
  }
};

plugin.checkAllLinks = () => {
  if (!plugin.disabled) {
    addLinks(Object.keys(window.links));
  }
};

const createLayer = () => {
  plugin.linkLayer = new L.FeatureGroup();
  window.layerChooser.addOverlay(plugin.linkLayer, 'Links to moved portals');

  window.map.on('layeradd', function (obj) {
    if (obj.layer === plugin.linkLayer) {
      delete plugin.disabled;
      plugin.checkAllLinks();
    }
  });
  window.map.on('layerremove', function (obj) {
    if (obj.layer === plugin.linkLayer) {
      plugin.disabled = true;
      plugin.linkLayer.clearLayers();
    }
  });

  if (!window.map.hasLayer(plugin.linkLayer)) {
    plugin.disabled = true;
  }
};

const addHooks = () => {
  window.addHook('mapDataRefreshEnd', plugin.checkAllLinks);
  window.addHook('portalDetailsUpdated', plugin.portalLoaded);
  window.addHook('linkRemoved', plugin.onLinkRemoved);
};

const setup = () => {
  createLayer();
  addHooks();
};
