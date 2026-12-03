import { readFileSync } from 'node:fs';
import { describe, it, before, after, beforeEach, afterEach } from 'mocha';
import { expect } from 'chai';
import sinon from 'sinon';
import { realLeaflet } from '../boundary/_leaflet.js';

/* eslint-disable no-unused-expressions */

window.plugin = window.plugin || {};
await import('../../plugins/cross-links.js');

const crossLinks = window.plugin.crossLinks;
const { L: realL, window: win } = realLeaflet();
if (!realL.geodesicPolyline) win.eval(readFileSync(new URL('../../core/external/L.Geodesic.js', import.meta.url), 'utf8'));

const ll = (lat, lng) => realL.latLng(lat, lng);

describe('cross-links', () => {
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
    crossLinks.linkLayer = realL.featureGroup();
    crossLinks.linkLayerGuids = {};
    delete crossLinks.disabled;
    sinon.stub(console, 'debug');
    sinon.stub(console, 'log');
  });

  afterEach(() => {
    window.links = replaced.links;
    window.plugin.drawTools = replaced.drawTools;
    sinon.restore();
  });

  describe('geometry', () => {
    const cross = (a0, a1, b0, b1) => crossLinks.greatCircleArcIntersect(ll(...a0), ll(...a1), ll(...b0), ll(...b1));

    it('finds arcs that cross', () => {
      expect(cross([0, 0], [1, 1], [0, 1], [1, 0])).to.be.true;
      expect(cross([1, 1], [0, 0], [1, 0], [0, 1])).to.be.true;
      expect(cross([35.68, 139.76], [35.7, 139.8], [35.71, 139.75], [35.67, 139.81])).to.be.true;
      // across the antimeridian: the short arcs
      expect(cross([-1, 179], [1, -179], [1, 179], [-1, -179])).to.be.true;
    });

    it('finds no crossing for arcs apart, touching, or sharing a portal', () => {
      expect(cross([0, 0], [1, 1], [0, 2], [1, 3])).to.be.false;
      expect(cross([0, 0], [1, 0], [0, 1], [1, 1])).to.be.false;
      expect(cross([0, 0], [1, 1], [1, 1], [2, 0])).to.be.false;
      expect(cross([0, 0], [1, 1], [0, 0], [1, 0])).to.be.false;
      expect(cross([0, 0], [0, 0], [0, 1], [1, 0])).to.be.false;
      expect(cross([0, 0], [1, 1], [0, 1], [0, 1])).to.be.false;
      // ends near but beyond the other arc
      expect(cross([0, 0], [1, 1], [0.6, 0.4], [2, -1])).to.be.false;
    });

    it('takes the arcs as great circles, not as straight lines on the map', () => {
      // the great circle from (60, 0) to (60, 90) is at 67.8° at 45°, where a straight line on the map stays at 60°
      expect(cross([60, 0], [60, 90], [61, 45], [70, 45])).to.be.true;
      expect(cross([60, 0], [60, 90], [55, 45], [66, 45])).to.be.false;
    });

    it('finds arcs on the same great circle that overlap', () => {
      expect(cross([0, 0], [0, 2], [0, 1], [0, 3])).to.be.true;
      expect(cross([0, 0], [0, 3], [0, 1], [0, 2])).to.be.true;
      expect(cross([0, 1], [0, 2], [0, 0], [0, 3])).to.be.true;
      expect(cross([0, 0], [0, 1], [0, 2], [0, 3])).to.be.false;
    });

    it('tests the edges of a line, and its closing edge only when closed', () => {
      const line = realL.polyline([ll(0, 0), ll(2, 0), ll(2, 2)]);
      expect(crossLinks.testPolyLine(line, link('a', [1, -1], [1, 1]))).to.be.true;
      expect(crossLinks.testPolyLine(line, link('a', [3, 1], [1, 1]))).to.be.true;
      expect(crossLinks.testPolyLine(line, link('a', [0, 2], [2, 0.5]))).to.be.false;
      expect(crossLinks.testPolyLine(line, link('a', [0, 2], [2, 0.5]), true)).to.be.true;
      expect(crossLinks.testPolyLine(line, link('a', [5, 5], [6, 6]), true)).to.be.false;
    });
  });

  describe('links crossing drawn items', () => {
    beforeEach(() => {
      window.plugin.drawTools.drawnItems.addLayer(realL.geodesicPolygon([ll(0, 0), ll(2, 0), ll(2, 2)]));
      window.plugin.drawTools.drawnItems.addLayer(realL.geodesicPolyline([ll(5, 5), ll(6, 6)]));
      window.plugin.drawTools.drawnItems.addLayer(realL.polyline([ll(7, 7), ll(8, 8)]));
      window.links = {
        closing: link('closing', [0, 2], [2, 0.5], 1),
        line: link('line', [5, 6], [6, 5]),
        plain: link('plain', [7, 8], [8, 7]),
        none: link('none', [3, 3], [4, 4]),
      };
    });

    it('shows the links that cross drawn polygons and geodesic lines', () => {
      crossLinks.checkAllLinks();

      expect(Object.keys(crossLinks.linkLayerGuids)).to.deep.equal(['closing', 'line']);
      const shown = crossLinks.linkLayerGuids.closing;
      expect(shown).to.be.instanceOf(realL.GeodesicPolyline);
      expect(crossLinks.linkLayer.hasLayer(shown)).to.be.true;
      expect(shown.options).to.include({ color: '#d22', opacity: 0.7, weight: 5, interactive: false, dashArray: '8,8', guid: 'closing' });
      expect(shown.getLatLngs().map((p) => [p.lat, p.lng])).to.deep.equal([
        [0, 2],
        [2, 0.5],
      ]);
    });

    it('starts again from no links on each check', () => {
      crossLinks.checkAllLinks();
      const first = crossLinks.linkLayerGuids.line;
      delete window.links.closing;
      crossLinks.checkAllLinks();
      expect(Object.keys(crossLinks.linkLayerGuids)).to.deep.equal(['line']);
      expect(crossLinks.linkLayerGuids.line).to.not.equal(first);
      expect(crossLinks.linkLayer.getLayers()).to.have.length(1);
    });

    it('shows a link once', () => {
      crossLinks.testLink(window.links.line);
      crossLinks.testLink(window.links.line);
      crossLinks.onLinkAdded({ link: window.links.line });
      expect(crossLinks.linkLayer.getLayers()).to.have.length(1);
    });

    it('tests the links against a new drawn layer only', () => {
      crossLinks.testAllLinksAgainstLayer(realL.geodesicPolyline([ll(3, 4), ll(4, 3)]));
      expect(Object.keys(crossLinks.linkLayerGuids)).to.deep.equal(['none']);
      crossLinks.testAllLinksAgainstLayer(realL.geodesicPolygon([ll(0, 0), ll(2, 0), ll(2, 2)]));
      expect(Object.keys(crossLinks.linkLayerGuids)).to.deep.equal(['none', 'closing']);
      crossLinks.testAllLinksAgainstLayer(realL.polyline([ll(7, 7), ll(8, 8)]));
      expect(Object.keys(crossLinks.linkLayerGuids)).to.deep.equal(['none', 'closing']);
    });

    it('does nothing while the layer is off', () => {
      crossLinks.disabled = true;
      crossLinks.checkAllLinks();
      crossLinks.onLinkAdded({ link: window.links.line });
      crossLinks.testAllLinksAgainstLayer(realL.geodesicPolyline([ll(3, 4), ll(4, 3)]));
      expect(crossLinks.linkLayer.getLayers()).to.be.empty;
    });

    it('removes the links gone from the map', () => {
      crossLinks.checkAllLinks();
      delete window.links.line;
      crossLinks.onMapDataRefreshEnd();
      expect(Object.keys(crossLinks.linkLayerGuids)).to.deep.equal(['closing']);
      expect(crossLinks.linkLayer.getLayers()).to.have.length(1);
    });
  });
});
