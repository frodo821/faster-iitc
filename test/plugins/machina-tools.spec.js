import { describe, it, before, after, beforeEach, afterEach } from 'mocha';
import { expect } from 'chai';
import sinon from 'sinon';

/* global IITC, L */
/* eslint-disable no-unused-expressions */

window.plugin = window.plugin || {};
await import('../../plugins/machina-tools.js');

const machinaTools = window.plugin.machinaTools;

// a cluster: seed S linked to A, too far for its level, and B, A linked to C; X is an agent portal with no links
const E6 = 1e6;
const portalAt = (guid, lat, lng, level, team = window.TEAM_MAC, resonators = []) => ({
  options: { guid, level, team, data: { latE6: lat * E6, lngE6: lng * E6, title: 'Portal ' + guid, resonators, resCount: resonators.length } },
  getLatLng: () => new L.LatLng(lat, lng),
});
const linkOf = (guid, from, to, timestamp) => ({
  options: {
    team: window.TEAM_MAC,
    timestamp,
    data: {
      oGuid: from.options.guid,
      oLatE6: from.options.data.latE6,
      oLngE6: from.options.data.lngE6,
      dGuid: to.options.guid,
      dLatE6: to.options.data.latE6,
      dLngE6: to.options.data.lngE6,
    },
  },
});

describe('machina-tools', () => {
  let savedPortal;
  let savedFormats;

  before(() => {
    // a flat distance of 100 km per degree, which the stub LatLng lacks
    L.LatLng.prototype.distanceTo = function (other) {
      return Math.hypot(this.lat - other.lat, this.lng - other.lng) * 100000;
    };
  });

  after(() => {
    delete L.LatLng.prototype.distanceTo;
  });

  beforeEach(() => {
    const S = portalAt('S', 0, 0, 3, window.TEAM_MAC, [{ level: 5 }, { level: 2 }]);
    const A = portalAt('A', 0, 0.006, 1);
    const B = portalAt('B', 0.001, 0, 2);
    const C = portalAt('C', 0, 0.007, 1);
    const X = portalAt('X', 1, 1, 7, window.TEAM_ENL);
    window.portals = { S, A, B, C, X };
    window.links = { l1: linkOf('l1', S, B, 2000), l2: linkOf('l2', S, A, 1000), l3: linkOf('l3', A, C, 3000) };
    const links = { S: { in: [], out: ['l1', 'l2'] }, A: { in: ['l2'], out: ['l3'] }, B: { in: ['l1'], out: [] }, C: { in: ['l3'], out: [] } };
    savedPortal = IITC.portal;
    IITC.portal = {
      getLinks: (guid) => links[guid] || { in: [], out: [] },
      zoomToAndShow: sinon.stub(),
      display: { renderDetails: sinon.stub() },
    };
    // legacy aliases of IITC.utils, when the utils are loaded
    savedFormats = { digits: window.digits, formatDistance: window.formatDistance };
    window.digits = (n) => String(n);
    window.formatDistance = (d) => `${d}m`;
  });

  afterEach(() => {
    IITC.portal = savedPortal;
    Object.assign(window, savedFormats);
    delete window.portals;
    delete window.links;
    sinon.restore();
    document.body.innerHTML = '';
  });

  describe('parent and seed', () => {
    it('finds the portal that linked to a portal, and the first of the chain', () => {
      expect(machinaTools.findParent('C')).to.deep.equal({ guid: 'A', lat: 0, lng: 0.006 });
      expect(machinaTools.findParent('S')).to.be.undefined;
      expect(machinaTools.findSeed('C')).to.deep.equal({ guid: 'S', lat: 0, lng: 0 });
      expect(machinaTools.findSeed('S')).to.deep.equal({ guid: 'S', lat: 0, lng: 0 });
      expect(machinaTools.findSeed('nowhere')).to.be.undefined;
    });

    it('goes to the parent or the seed, or says there is none', () => {
      machinaTools.goToParent('C');
      expect(IITC.portal.zoomToAndShow.lastCall.args).to.deep.equal(['A', [0, 0.006]]);
      machinaTools.goToSeed('C');
      expect(IITC.portal.zoomToAndShow.lastCall.args).to.deep.equal(['S', [0, 0]]);

      const dialog = sinon.stub(window, 'dialog');
      machinaTools.goToParent('S');
      const options = dialog.firstCall.args[0];
      expect($(options.html).prop('outerHTML')).to.equal('<div id="no-machina-parent">No Parent found.</div>');
      expect(options.title).to.equal('Machina Tools');
      expect(options.id).to.equal('no-machina-parent');
    });
  });

  describe('cluster', () => {
    it('gathers the portals of a cluster from its seed, with their links in time order', () => {
      const cluster = machinaTools.gatherCluster({ guid: 'S' });

      expect(Object.keys(cluster)).to.deep.equal(['S', 'A', 'B', 'C']);
      expect(cluster.S).to.deep.include({ guid: 'S', depth: 0, level: 5, name: 'Portal S' });
      expect(cluster.S.latlng).to.deep.equal(new L.LatLng(0, 0));
      expect(cluster.S.children.map((c) => [c.childGuid, c.linkTime, Math.round(c.length)])).to.deep.equal([
        ['A', 1000, 600],
        ['B', 2000, 100],
      ]);
      expect(cluster.C).to.deep.include({ depth: 2, level: 1, children: [] });
      expect(machinaTools.gatherCluster(undefined)).to.be.undefined;
    });

    it('measures and places links from their data', () => {
      const data = window.links.l2.options.data;
      expect(machinaTools.getOLatLng(data)).to.deep.equal(new L.LatLng(0, 0));
      expect(machinaTools.getDLatLng(data)).to.deep.equal(new L.LatLng(0, 0.006));
      expect(machinaTools.getLinkLength(data)).to.be.closeTo(600, 1e-6);
    });

    it('guesses the level of a portal from the length of its link', () => {
      expect(machinaTools.guessLevelByRange(0)).to.equal(0);
      expect(machinaTools.guessLevelByRange(100)).to.equal(1);
      expect(machinaTools.guessLevelByRange(101)).to.equal(2);
      expect(machinaTools.guessLevelByRange(800)).to.equal(8);
      expect(machinaTools.guessLevelByRange(5000)).to.equal(0);
    });

    it('shows the longest links by level, marking those beyond the range', () => {
      const html = machinaTools.linkMaxLengthsHtml([0, 250, 200], 1);

      expect(html.prop('outerHTML')).to.equal(
        '<div class="machina-link-lengths">' +
          '<div class="machina-link-length" data-popover="100m">L1: 0m</div>' +
          '<div class="machina-link-length exceeded" data-popover="Link length exceeded expected range - 200m">L2: 250m</div>' +
          '<div class="machina-link-length" data-popover="300m">L3: 200m</div>' +
          '</div>'
      );
      expect(machinaTools.linkMaxLengthsHtml([7]).text()).to.equal('L0: 7m');
    });

    it('lists the portals of a cluster with their links', () => {
      const cluster = machinaTools.gatherCluster({ guid: 'S' });
      cluster.B.name = '';
      delete cluster.C;
      const node = machinaTools.clusterDisplayNode(cluster);

      expect(
        node
          .children('a')
          .map((i, a) => a.textContent)
          .get()
      ).to.deep.equal(['Portal S', 'Portal A', '[Click to load...]']);
      expect(node.text()).to.contain('Portal: Portal S(5) [Depth: 0]');
      const items = node
        .find('li')
        .map((i, li) => li.textContent)
        .get();
      expect(items).to.deep.equal([
        `${new Date(1000).toUTCString()} link to Portal A(1) - 600m (EXCEEDS EXPECTED MAX)`,
        `${new Date(2000).toUTCString()} link to [Click to load...](2) - 100m`,
        `${new Date(3000).toUTCString()} link to UNKNOWN`,
      ]);

      node.find('li a').first().trigger('click');
      expect(IITC.portal.display.renderDetails.lastCall.args).to.deep.equal(['A']);
    });

    it('shows a cluster in a dialog, and updates it while open', () => {
      const box = $('<div>');
      const dialog = sinon.stub(window, 'dialog').returns(box);

      machinaTools.displayCluster('C');
      const options = dialog.firstCall.args[0];
      expect(options.id).to.equal('machina-cluster-S');
      expect(options.title).to.equal('Machina Cluster');
      expect(options.html.attr('id')).to.equal('machina-cluster');
      expect(options.html.find('pre').text()).to.equal(JSON.stringify(machinaTools.gatherCluster({ guid: 'S' }), null, 4));
      expect(machinaTools._clusterDialogs.S).to.equal(box);

      machinaTools.displayCluster('A');
      expect(dialog.calledOnce).to.be.true;
      expect(box.find('#machina-cluster')).to.have.length(1);

      options.closeCallback();
      expect(machinaTools._clusterDialogs).to.deep.equal({});
    });
  });

  it('adds the Machina links to the details of a Machina portal', () => {
    document.body.innerHTML = '<div class="linkdetails"></div>';
    window.selectedPortal = 'C';
    sinon.stub(machinaTools, 'drawPortalExclusion');
    sinon.stub(machinaTools, 'refreshLinkLengths');
    sinon.stub(machinaTools, 'goToSeed');

    const savedCode = window.TEAM_CODE_MAC;
    window.TEAM_CODE_MAC = 'M';
    try {
      machinaTools.onPortalDetailsUpdated({ portalData: { team: 'E' } });
      expect(document.querySelector('.linkdetails').children).to.have.length(0);
      machinaTools.onPortalDetailsUpdated({ portalData: { team: 'M' } });
      document.querySelectorAll('.linkdetails aside a')[1].click();
      expect(machinaTools.goToSeed.lastCall.args).to.deep.equal(['C']);
    } finally {
      window.TEAM_CODE_MAC = savedCode;
      delete window.selectedPortal;
    }

    const links = [...document.querySelectorAll('.linkdetails aside a')];
    expect(links.map((a) => [a.textContent, a.dataset.popover])).to.deep.equal([
      ['Find Parent', 'Find Machina Parent'],
      ['Find Seed', 'Find Machina Seed'],
      ['Cluster Details', 'Display Machina Cluster'],
    ]);
    expect(machinaTools.drawPortalExclusion.lastCall.args[0]).to.equal(window.portals.C);
  });

  it('greys out the circle layer while the map has no portals', () => {
    document.body.innerHTML =
      '<div class="leaflet-control-layers-list"><label><span> Machina Level Up Link Radius</span></label><label><span> Other</span></label></div>';
    const [layerLabel, otherLabel] = document.querySelectorAll('label');
    // a browser rejects the :contains of jQuery in querySelectorAll, so jQuery matches it itself; jsdom takes it, and
    // matches nothing
    const querySelectorAll = document.querySelectorAll;
    sinon.stub(document, 'querySelectorAll').callsFake(function (selector) {
      if (selector.includes(':contains')) throw new SyntaxError(`not a valid selector: ${selector}`);
      return querySelectorAll.call(this, selector);
    });
    let shown = true;
    machinaTools.circleDisplayLayer = {};
    machinaTools.displayLayer = {
      hasLayer: () => shown,
      addLayer: () => (shown = true),
      removeLayer: () => (shown = false),
    };
    const zoomLevelHasPortals = sinon.stub(machinaTools, 'zoomLevelHasPortals').returns(false);

    machinaTools.zoomEnded();
    expect(shown).to.be.false;
    expect(layerLabel.className).to.equal('disabled');
    expect(layerLabel.getAttribute('data-popover')).to.equal('Zoom in to show those.');
    expect(otherLabel.hasAttribute('class')).to.be.false;

    zoomLevelHasPortals.returns(true);
    machinaTools.zoomEnded();
    expect(shown).to.be.true;
    expect(layerLabel.className).to.equal('');
    expect(layerLabel.hasAttribute('data-popover')).to.be.false;
  });
});
