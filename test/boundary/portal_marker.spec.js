import { describe, it, before, after, beforeEach, afterEach } from 'mocha';
import { expect } from 'chai';
import sinon from 'sinon';
import { realLeaflet, createMap } from './_leaflet.js';

/* global IITC */
/* eslint-disable no-unused-expressions */

/**
 * Boundary of the portal marker, L.PortalMarker, as plugins see it: a Leaflet circle marker class with the
 * portal data in its options, the style statics plugins read, how newer data updates it, how highlighters and
 * the selection style it, and what its mouse events do.
 * Baseline: upstream.
 */

const { L, window: win } = realLeaflet();

// the marker class is made on the Leaflet that is global when its module runs: a module instance of its own here
await import('../../core/code/utils.js');
await import('../../core/code/portal.js');
await import('../../core/code/options.js');
await import('../../core/code/options_general.js');
await import('../../core/code/portal_highlighter.js');
{
  const stubL = globalThis.L;
  globalThis.L = L;
  globalThis.IITC.map ||= {};
  try {
    await import('../../core/code/portal_marker.js?leaflet');
  } finally {
    globalThis.L = stubL;
  }
}

const GUID = 'portal-guid';

// summary data as the map data decodes it
const summary = (extra) => ({
  guid: GUID,
  timestamp: 100,
  latE6: 36100000,
  lngE6: 140100000,
  team: 'ENLIGHTENED',
  level: 5,
  health: 100,
  resCount: 8,
  image: 'image.png',
  title: 'Portal',
  ornaments: [],
  ...extra,
});

describe('boundary: L.PortalMarker', () => {
  let stubL;
  let saved;
  let map;

  before(() => {
    stubL = globalThis.L;
    globalThis.L = L;
  });
  after(() => {
    globalThis.L = stubL;
  });

  beforeEach(() => {
    saved = {
      map: window.map,
      selectedPortal: window.selectedPortal,
      COLOR_SELECTED_PORTAL: window.COLOR_SELECTED_PORTAL,
      DEFAULT_ZOOM: window.DEFAULT_ZOOM,
      highlighters: window._highlighters,
      current: window._current_highlighter,
      details: IITC.portal.details,
      display: IITC.portal.display,
    };
    map = createMap(L, win);
    window.map = map;
    window.selectedPortal = null;
    window.COLOR_SELECTED_PORTAL = '#f0f';
    window.DEFAULT_ZOOM = 15;
    window._highlighters = null;
    window._current_highlighter = undefined;
    L.Browser.mobile = false;
    map.setZoom(15, { animate: false }); // marker scale 1
    IITC.portal.details = { store: sinon.spy(), isFresh: sinon.stub().returns(false), request: sinon.spy() };
    IITC.portal.display = { select: sinon.spy(), renderDetails: sinon.spy() };
    // the window of test/_mocks.js has no timers of its own; these reach the (fake) global ones
    window.setTimeout = (...args) => setTimeout(...args);
    window.clearTimeout = (id) => clearTimeout(id);
  });

  afterEach(() => {
    map.remove();
    window.map = saved.map;
    window.selectedPortal = saved.selectedPortal;
    window.COLOR_SELECTED_PORTAL = saved.COLOR_SELECTED_PORTAL;
    window.DEFAULT_ZOOM = saved.DEFAULT_ZOOM;
    window._highlighters = saved.highlighters;
    window._current_highlighter = saved.current;
    IITC.portal.details = saved.details;
    IITC.portal.display = saved.display;
    delete window.setTimeout;
    delete window.clearTimeout;
    sinon.restore();
  });

  const create = (data = summary()) => IITC.portal.marker.create(L.latLng(data.latE6 / 1e6, data.lngE6 / 1e6), data);

  describe('class', () => {
    it('is a Leaflet circle marker class, made with extend, that plugins can extend in turn', () => {
      const marker = create();
      expect(marker).to.be.an.instanceof(L.PortalMarker);
      expect(marker).to.be.an.instanceof(L.CircleMarker);
      expect(L.PortalMarker.extend).to.equal(L.CircleMarker.extend);
      const Sub = L.PortalMarker.extend({ extra: () => 'x' });
      expect(new Sub(L.latLng(1, 2), summary()).extra()).to.equal('x');
    });

    it('has its methods on the prototype', () => {
      for (const name of [
        'initialize',
        'willUpdate',
        'updateDetails',
        'getDetails',
        'isPlaceholder',
        'hasFullDetails',
        'setStyle',
        'setMarkerStyle',
        'setSelected',
        '_style',
        '_scale',
      ]) {
        expect(L.PortalMarker.prototype[name], name).to.be.a('function');
      }
    });

    it('offers the style statics', () => {
      expect(L.PortalMarker.portalBaseStyle).to.deep.equal({ stroke: true, opacity: 1, fill: true, fillOpacity: 0.5, interactive: true });
      expect(L.PortalMarker.placeholderStyle).to.deep.equal({ dashArray: '1,2', weight: 1 });
      expect(L.PortalMarker.LEVEL_TO_WEIGHT).to.deep.equal([2, 2, 2, 2, 2, 3, 3, 4, 4]);
      expect(L.PortalMarker.LEVEL_TO_RADIUS).to.deep.equal([7, 7, 7, 7, 8, 8, 9, 10, 11]);
    });
  });

  describe('data', () => {
    it('keeps the data in its options: guid, level, team id, timestamp, data and ent', () => {
      const data = summary({ ent: ['ent'] });
      const marker = create(data);
      expect(marker.options).to.include({ guid: GUID, level: 5, team: window.TEAM_ENL, timestamp: 100 });
      expect(marker.options.data).to.equal(data);
      expect(marker.options.ent).to.deep.equal(['ent']);
      expect(marker.getDetails()).to.equal(data);
      expect(marker.getLatLng()).to.include({ lat: 36.1, lng: 140.1 });
    });

    it('takes a neutral portal for level 0', () => {
      const marker = create(summary({ team: 'NEUTRAL', level: 1 }));
      expect(marker.options).to.include({ level: 0, team: window.TEAM_NONE });
    });

    it('tells placeholders and full details apart, and stores full details in the details cache', () => {
      expect(create(summary({ level: undefined })).isPlaceholder()).to.be.true;
      const marker = create();
      expect(marker.isPlaceholder()).to.be.false;
      expect(marker.hasFullDetails()).to.be.false;
      expect(IITC.portal.details.store.called).to.be.false;

      const full = summary({ mods: [], resonators: [], owner: 'agent' });
      const detailed = create(full);
      expect(detailed.hasFullDetails()).to.be.true;
      expect(IITC.portal.details.store.calledWith(GUID, full)).to.be.true;
    });
  });

  describe('willUpdate', () => {
    it('takes newer data, and not older data', () => {
      const marker = create();
      expect(marker.willUpdate(summary({ timestamp: 101 }))).to.be.true;
      expect(marker.willUpdate(summary({ timestamp: 99, mods: [] }))).to.be.false;
    });

    it('takes data of the same time only if it brings details or history', () => {
      const marker = create();
      expect(marker.willUpdate(summary())).to.be.false;
      expect(marker.willUpdate(summary({ mods: [] }))).to.be.true;
      expect(marker.willUpdate(summary({ history: { _raw: 1 } }))).to.be.true;
    });

    it('takes placeholder data only when newer and of another team', () => {
      const marker = create();
      expect(marker.willUpdate({ guid: GUID, timestamp: 101, team: 'ENLIGHTENED', latE6: 0, lngE6: 0 })).to.be.false;
      expect(marker.willUpdate({ guid: GUID, timestamp: 101, team: 'RESISTANCE', latE6: 0, lngE6: 0 })).to.be.true;
      expect(marker.willUpdate({ guid: GUID, timestamp: 99, team: 'RESISTANCE', latE6: 0, lngE6: 0 })).to.be.false;
    });

    it('lets real data of the same team replace a placeholder', () => {
      const marker = create(summary({ level: undefined }));
      expect(marker.willUpdate(summary())).to.be.true;
    });
  });

  describe('updateDetails', () => {
    it('adds the details of data of the same time to what it has', () => {
      const marker = create();
      const data = marker.getDetails();
      marker.updateDetails({ guid: GUID, timestamp: 100, latE6: 36100000, lngE6: 140100000, level: 5, mods: ['m'], owner: 'agent', ent: ['e'] });
      expect(marker.getDetails()).to.equal(data);
      expect(data).to.include({ title: 'Portal', owner: 'agent' });
      expect(data.mods).to.deep.equal(['m']);
      expect(marker.options.ent).to.deep.equal(['e']);
    });

    it('takes newer data in place, with the history it had when the new data has none', () => {
      const marker = create(summary({ history: { _raw: 3, visited: true } }));
      const newer = summary({ timestamp: 200, level: 6, team: 'RESISTANCE' });
      marker.updateDetails(newer);
      expect(marker.getDetails()).to.equal(newer);
      expect(newer.history).to.deep.equal({ _raw: 3, visited: true });
      expect(marker.options).to.include({ level: 6, team: window.TEAM_RES, timestamp: 200 });
    });

    it('keeps title, image and history when a newer placeholder changes the team', () => {
      const marker = create(summary({ history: { _raw: 1 } }));
      marker.updateDetails({ guid: GUID, timestamp: 200, latE6: 36100000, lngE6: 140100000, team: 'RESISTANCE' });
      expect(marker.getDetails()).to.include({ title: 'Portal', image: 'image.png', team: 'RESISTANCE' });
      expect(marker.getDetails().history).to.deep.equal({ _raw: 1 });
      expect(marker.isPlaceholder()).to.be.true;
    });

    it('moves the marker when the portal moved', () => {
      const marker = create();
      marker.updateDetails(summary({ timestamp: 200, latE6: 36200000 }));
      expect(marker.getLatLng().lat).to.equal(36.2);
    });
  });

  describe('style', () => {
    it('is colored by team and sized by level and zoom', () => {
      const marker = create();
      expect(marker.options).to.include({ color: window.COLORS[window.TEAM_ENL], fillColor: window.COLORS[window.TEAM_ENL], radius: 8, weight: 3 });
      expect(marker.options).to.include({ stroke: true, fill: true, fillOpacity: 0.5, opacity: 1, interactive: true });
      expect(marker.options.dashArray).to.equal(null);
    });

    it('draws placeholders thin and dashed', () => {
      const marker = create(summary({ level: undefined }));
      expect(marker.options).to.include({ weight: 1, dashArray: '1,2' });
    });

    it('applies what the active highlighter sets with setStyle, which only stores the style', () => {
      const marker = create();
      const highlight = sinon.spy((data) => {
        expect(data.portal.setStyle({ fillColor: 'red', fillOpacity: 1 })).to.equal(data.portal);
      });
      window._highlighters = { Test: { highlight } };
      window._current_highlighter = 'Test';

      marker.setMarkerStyle();

      expect(highlight.calledOnceWith({ portal: marker })).to.be.true;
      expect(marker.options).to.include({ fillColor: 'red', fillOpacity: 1, color: window.COLORS[window.TEAM_ENL] });
    });

    it('applies a style the highlighter returns', () => {
      const marker = create();
      window._highlighters = { Test: { highlight: () => ({ fillColor: 'blue' }) } };
      window._current_highlighter = 'Test';
      marker.setMarkerStyle();
      expect(marker.options.fillColor).to.equal('blue');
    });

    it('outlines the selected portal in the selection color, over the highlighter', () => {
      window._highlighters = { Test: { highlight: (data) => data.portal.setStyle({ color: 'red' }) } };
      window._current_highlighter = 'Test';
      window.selectedPortal = GUID;
      const marker = create().addTo(map);
      expect(marker.options.color).to.equal('#f0f');

      marker.setSelected(false);
      expect(marker.options.color).to.equal('red');

      IITC.portal.marker.setStyle(marker, true);
      expect(marker.options.color).to.equal('#f0f');
    });
  });

  describe('events', () => {
    it('selects the portal and shows its details on click', () => {
      const marker = create().addTo(map);
      marker.fire('click');
      expect(IITC.portal.display.select.calledOnceWithExactly(GUID, 'click')).to.be.true;
      expect(IITC.portal.display.renderDetails.calledOnceWithExactly(GUID)).to.be.true;
    });

    it('zooms to the portal on double click', () => {
      const marker = create().addTo(map);
      const setView = sinon.stub(map, 'setView');
      marker.fire('dblclick');
      expect(IITC.portal.display.select.calledOnceWithExactly(GUID, 'dblclick')).to.be.true;
      expect(setView.calledOnce).to.be.true;
      expect(setView.firstCall.args[0]).to.equal(marker.getLatLng());
      expect(setView.firstCall.args[1]).to.equal(15);
    });

    it('prefetches the details while the mouse stays on the marker', () => {
      const clock = sinon.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      const marker = create().addTo(map);

      marker.fire('mouseover');
      clock.tick(100);
      marker.fire('mouseout');
      clock.tick(1000);
      expect(IITC.portal.details.request.called).to.be.false;

      marker.fire('mouseover');
      clock.tick(200);
      expect(IITC.portal.details.request.calledOnceWithExactly(GUID, true)).to.be.true;
    });

    it('does not prefetch fresh details', () => {
      const clock = sinon.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      IITC.portal.details.isFresh.returns(true);
      const marker = create().addTo(map);
      marker.fire('mouseover');
      clock.tick(1000);
      expect(IITC.portal.details.request.called).to.be.false;
    });
  });
});
