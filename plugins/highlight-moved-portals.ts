// @author         screach
// @name           Highlight moved portals
// @category       Highlighter
// @version        0.1.3
// @description    Highlights portals with links with different location data

import type { HighlightData } from '../core/code/portal_highlighter';
import type { LinkLayer } from '../core/code/map_renderer';

interface MovedPortals {
  styles: L.PathOptions;
  highlightMovedPortals: (data: HighlightData) => void;
}

declare global {
  interface IITCPlugins {
    portalHighlighterMovedPortals: MovedPortals;
  }
}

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
const movedPortals = {} as MovedPortals;
window.plugin.portalHighlighterMovedPortals = movedPortals;

// exposed objects
movedPortals.styles = {
  fillOpacity: 1,
  fillColor: '#FF0000',
};

const getLinkData = (lguid: string) => {
  return (window.links[lguid] as LinkLayer).options.data;
};

const toLatLng = (latE6: number, lngE6: number) => {
  return new L.LatLng(latE6 / 1e6, lngE6 / 1e6);
};

const getDLatLng = (lguid: string) => {
  const linkData = getLinkData(lguid);
  return toLatLng(linkData.dLatE6, linkData.dLngE6);
};

const getOLatLng = (lguid: string) => {
  const linkData = getLinkData(lguid);
  return toLatLng(linkData.oLatE6, linkData.oLngE6);
};

movedPortals.highlightMovedPortals = (data) => {
  const portalData = data.portal.options.data;
  const latLng = toLatLng(portalData.latE6, portalData.lngE6);

  const portalLinks = IITC.portal.getLinks(data.portal.options.guid);
  if (portalLinks.in.some((lguid) => !getDLatLng(lguid).equals(latLng)) || portalLinks.out.some((lguid) => !getOLatLng(lguid).equals(latLng))) {
    data.portal.setStyle(movedPortals.styles);
  }
};

const setup = () => {
  IITC.portal.highlighter.add('Moved portals', movedPortals.highlightMovedPortals);
};
