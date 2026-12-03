import { readFileSync } from 'node:fs';
import { describe, it, before, after, beforeEach, afterEach } from 'mocha';
import { expect } from 'chai';
import sinon from 'sinon';
import { realLeaflet } from '../boundary/_leaflet.js';

/* eslint-disable no-unused-expressions */

window.plugin = window.plugin || {};
await import('../../plugins/done-links.js');

const doneLinks = window.plugin.doneLinks;
const { L: realL, window: win } = realLeaflet();
if (!realL.geodesicPolyline) win.eval(readFileSync(new URL('../../core/external/L.Geodesic.js', import.meta.url), 'utf8'));

const ll = (lat, lng) => realL.latLng(lat, lng);

describe('done-links', () => {
  let stubL;
  let replaced;

  const link = (guid, from, to, team = 2) => realL.geodesicPolyline([ll(...from), ll(...to)], { guid, team });

  before(() => {
    stubL = globalThis.L;
    globalThis.L = realL;
  });

  after(() => {
    globalThis.L = stubL;
  });

  beforeEach(() => {
    replaced = { links: window.links, drawTools: window.plugin.drawTools };
    window.plugin.drawTools = { drawnItems: realL.featureGroup() };
    window.links = {};
    doneLinks.linkLayer = realL.featureGroup();
    doneLinks.linkLayerGuids = {};
    delete doneLinks.disabled;
    sinon.stub(console, 'debug');
    sinon.stub(console, 'log');
  });

  afterEach(() => {
    window.links = replaced.links;
    window.plugin.drawTools = replaced.drawTools;
    sinon.restore();
  });

  describe('geometry', () => {
    it('matches a link in either direction', () => {
      expect(doneLinks.sameLink(ll(0, 0), ll(1, 1), ll(0, 0), ll(1, 1))).to.be.true;
      expect(doneLinks.sameLink(ll(0, 0), ll(1, 1), ll(1, 1), ll(0, 0))).to.be.true;
      expect(doneLinks.sameLink(ll(0, 0), ll(1, 1), ll(0, 0), ll(1, 2))).to.be.false;
      expect(doneLinks.sameLink(ll(0, 0), ll(1, 1), ll(0, 0), ll(0, 0))).to.be.false;
    });

    it('matches the edges of a line, and its closing edge only when closed', () => {
      const line = realL.polyline([ll(0, 0), ll(1, 0), ll(1, 1)]);
      expect(doneLinks.testPolyLine(line, link('a', [1, 0], [0, 0]))).to.be.true;
      expect(doneLinks.testPolyLine(line, link('a', [1, 0], [1, 1]))).to.be.true;
      expect(doneLinks.testPolyLine(line, link('a', [1, 1], [0, 0]))).to.be.false;
      expect(doneLinks.testPolyLine(line, link('a', [1, 1], [0, 0]), true)).to.be.true;
      expect(doneLinks.testPolyLine(line, link('a', [2, 2], [0, 0]), true)).to.be.false;
    });
  });

  describe('links matching drawn items', () => {
    beforeEach(() => {
      window.plugin.drawTools.drawnItems.addLayer(realL.geodesicPolygon([ll(0, 0), ll(1, 0), ll(1, 1)]));
      window.plugin.drawTools.drawnItems.addLayer(realL.geodesicPolyline([ll(5, 5), ll(6, 6)]));
      window.plugin.drawTools.drawnItems.addLayer(realL.polyline([ll(7, 7), ll(8, 8)]));
      window.links = {
        closing: link('closing', [0, 0], [1, 1], 1),
        line: link('line', [6, 6], [5, 5]),
        plain: link('plain', [7, 7], [8, 8]),
        none: link('none', [0, 0], [5, 5]),
      };
    });

    it('shows the links that are edges of drawn polygons and geodesic lines', () => {
      doneLinks.checkAllLinks();

      expect(Object.keys(doneLinks.linkLayerGuids)).to.deep.equal(['closing', 'line']);
      const shown = doneLinks.linkLayerGuids.closing;
      expect(shown).to.be.instanceOf(realL.GeodesicPolyline);
      expect(doneLinks.linkLayer.hasLayer(shown)).to.be.true;
      expect(shown.options).to.include({ color: '#0088FF', opacity: 0.8, weight: 6, interactive: false, dashArray: '6,12', guid: 'closing' });
      expect(shown.getLatLngs().map((p) => [p.lat, p.lng])).to.deep.equal([
        [0, 0],
        [1, 1],
      ]);
    });

    it('starts again from no links on each check', () => {
      doneLinks.checkAllLinks();
      const first = doneLinks.linkLayerGuids.line;
      delete window.links.closing;
      doneLinks.checkAllLinks();
      expect(Object.keys(doneLinks.linkLayerGuids)).to.deep.equal(['line']);
      expect(doneLinks.linkLayerGuids.line).to.not.equal(first);
      expect(doneLinks.linkLayer.getLayers()).to.have.length(1);
    });

    it('shows a link once', () => {
      doneLinks.testLink(window.links.line);
      doneLinks.testLink(window.links.line);
      doneLinks.onLinkAdded({ link: window.links.line });
      expect(doneLinks.linkLayer.getLayers()).to.have.length(1);
    });

    it('tests the links against a new drawn layer only', () => {
      doneLinks.testAllLinksAgainstLayer(realL.geodesicPolyline([ll(0, 0), ll(5, 5)]));
      expect(Object.keys(doneLinks.linkLayerGuids)).to.deep.equal(['none']);
      doneLinks.testAllLinksAgainstLayer(realL.geodesicPolygon([ll(1, 1), ll(0, 0), ll(5, 5)]));
      expect(Object.keys(doneLinks.linkLayerGuids)).to.deep.equal(['none', 'closing']);
      doneLinks.testAllLinksAgainstLayer(realL.polyline([ll(7, 7), ll(8, 8)]));
      expect(Object.keys(doneLinks.linkLayerGuids)).to.deep.equal(['none', 'closing']);
    });

    it('does nothing while the layer is off', () => {
      doneLinks.disabled = true;
      doneLinks.checkAllLinks();
      doneLinks.onLinkAdded({ link: window.links.line });
      doneLinks.testAllLinksAgainstLayer(realL.geodesicPolyline([ll(0, 0), ll(5, 5)]));
      expect(doneLinks.linkLayer.getLayers()).to.be.empty;
    });

    it('removes the links gone from the map', () => {
      doneLinks.checkAllLinks();
      delete window.links.line;
      doneLinks.onMapDataRefreshEnd();
      expect(Object.keys(doneLinks.linkLayerGuids)).to.deep.equal(['closing']);
      expect(doneLinks.linkLayer.getLayers()).to.have.length(1);
    });
  });
});
