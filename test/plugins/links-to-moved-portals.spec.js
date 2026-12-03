import { describe, it, before, after, beforeEach, afterEach } from 'mocha';
import { expect } from 'chai';
import sinon from 'sinon';
import { runPlugin } from './_run-plugin.js';

/* global IITC, L */
/* eslint-disable no-unused-expressions */

describe('links-to-moved-portals', () => {
  const saved = {};
  let plugin;

  before(() => {
    Object.assign(saved, { geodesicPolyline: L.geodesicPolyline, portals: window.portals, links: window.links, portal: IITC.portal });
    L.geodesicPolyline = (latlngs, options) => ({
      latlngs,
      options,
      remove: sinon.spy(),
      addTo(layer) {
        layer.layers.push(this);
      },
    });
    runPlugin('links-to-moved-portals');
    plugin = window.plugin.linksToMovedPortals;
  });

  after(() => {
    L.geodesicPolyline = saved.geodesicPolyline;
    Object.assign(window, { portals: saved.portals, links: saved.links });
    IITC.portal = saved.portal;
  });

  beforeEach(() => {
    delete plugin.disabled;
    plugin.linkLayer = {
      layers: [],
      getLayers() {
        return this.layers;
      },
    };
    window.portals = {
      o: { options: { data: { latE6: 1000000, lngE6: 2000000 } } },
      d: { options: { data: { latE6: 3000000, lngE6: 4000000 } } },
    };
  });

  afterEach(() => sinon.restore());

  const link = (guid, ends) => ({
    options: { guid, data: { oGuid: 'o', dGuid: 'd', oLatE6: 1000000, oLngE6: 2000000, dLatE6: 3000000, dLngE6: 4000000, ...ends } },
    getLatLngs: () => [guid, 'ends'],
  });

  it('draws a link one of whose ends is not where its portal is', () => {
    plugin.addLink(link('l1', { oLatE6: 1000001 }));
    plugin.addLink(link('l2', { dLngE6: 4000001 }));
    expect(plugin.linkLayer.layers.map((poly) => [poly.latlngs, poly.options])).to.deep.equal([
      [['l1', 'ends'], { ...plugin.styles, guid: 'l1' }],
      [['l2', 'ends'], { ...plugin.styles, guid: 'l2' }],
    ]);
    expect(plugin.styles).to.deep.equal({ color: '#F00', opacity: 1, weight: 3, interactive: false, dashArray: '4,4' });
  });

  it('leaves links that end at their portals, or whose portals are not loaded', () => {
    plugin.addLink(link('l1', {}));
    delete window.portals.o;
    plugin.addLink(link('l2', { oLatE6: 5 }));
    expect(plugin.linkLayer.layers).to.deep.equal([]);
  });

  it('draws a link once, and nothing while the layer is off', () => {
    plugin.addLink(link('l1', { oLatE6: 5 }));
    plugin.addLink(link('l1', { oLatE6: 5 }));
    plugin.disabled = true;
    plugin.addLink(link('l2', { oLatE6: 5 }));
    expect(plugin.linkLayer.layers.map((poly) => poly.options.guid)).to.deep.equal(['l1']);
  });

  it('checks the links of a portal when its details load, and all links on refresh', () => {
    window.links = { a: link('a', { oLatE6: 5 }), b: link('b', {}), c: link('c', { dLatE6: 5 }) };
    IITC.portal = { getLinks: (guid) => (guid === 'p' ? { in: ['c'], out: ['b'] } : { in: [], out: [] }) };
    plugin.portalLoaded({ guid: 'p' });
    expect(plugin.linkLayer.layers.map((poly) => poly.options.guid)).to.deep.equal(['c']);
    plugin.checkAllLinks();
    expect(plugin.linkLayer.layers.map((poly) => poly.options.guid)).to.deep.equal(['c', 'a']);
  });

  it('removes the drawing of a link that goes', () => {
    plugin.addLink(link('l1', { oLatE6: 5 }));
    const [poly] = plugin.linkLayer.layers;
    plugin.onLinkRemoved({ link: link('other', {}) });
    expect(poly.remove.called).to.be.false;
    plugin.onLinkRemoved({ link: link('l1', {}) });
    expect(poly.remove.calledOnce).to.be.true;
  });
});
