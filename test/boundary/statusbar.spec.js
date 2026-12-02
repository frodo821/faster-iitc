import { describe, it, before, beforeEach, afterEach } from 'mocha';
import { expect } from 'chai';
import sinon from 'sinon';

/* global IITC */
/* eslint-disable no-unused-expressions */

/**
 * Boundary of the status bar: the data plugins read from IITC.statusbar, its templates, and what an app
 * that offers app.setPortalStatus / app.setMapStatus / app.setProgress receives.
 * Baseline: upstream (see ./deviations.js).
 */

let statusbar;

before(async () => {
  await import('../../core/code/utils.js');
  await import('../../core/code/map.js');
  await import('../../core/code/map_cache.js');
  await import('../../core/code/portal.js');
  await import('../../core/code/portal_details.js');
  await import('../../core/code/statusbar.js');
  // other suites replace IITC.statusbar with a stub, so keep the real one
  statusbar = IITC.statusbar;
});

const GUID = 'statusbar-portal';

// details of a fully deployed portal: eight L8 resonators at half energy
const fullDetails = () => ({
  guid: GUID,
  title: 'Portal',
  team: 'E',
  level: 8,
  health: 50,
  resonators: Array.from({ length: 8 }, () => ({ level: 8, energy: 3000, owner: 'agent' })),
});

describe('boundary: IITC.statusbar', () => {
  let saved;
  let clock;
  let detailsGet;

  beforeEach(() => {
    saved = {
      statusbar: IITC.statusbar,
      portals: window.portals,
      app: window.app,
      isApp: window.isApp,
      activeRequests: window.activeRequests,
      failedRequestCount: window.failedRequestCount,
      mapRequest: IITC.map.request,
      tiles: IITC.map.tiles,
    };
    IITC.statusbar = statusbar;
    clock = sinon.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    window.portals = { [GUID]: { options: { data: { guid: GUID, title: 'Portal', team: 'E', level: 8, health: 50 } } } };
    detailsGet = sinon.stub(IITC.portal.details, 'get').returns(undefined);
    statusbar.portal._lastSentData = null;
  });

  afterEach(() => {
    clock.restore();
    sinon.restore();
    Object.assign(window, {
      portals: saved.portals,
      app: saved.app,
      isApp: saved.isApp,
      activeRequests: saved.activeRequests,
      failedRequestCount: saved.failedRequestCount,
    });
    IITC.statusbar = saved.statusbar;
    IITC.map.request = saved.mapRequest;
    IITC.map.tiles = saved.tiles;
  });

  describe('portal.getData', () => {
    it('is null without a portal', () => {
      expect(statusbar.portal.getData(undefined)).to.be.null;
    });

    it('describes a portal from map data, loading until its details are cached', () => {
      expect(statusbar.portal.getData(GUID)).to.deep.equal({
        guid: GUID,
        team: 'E',
        level: 8,
        isNeutral: false,
        title: 'Portal',
        health: 50,
        resonators: null,
        levelColor: window.COLORS_LVL[8],
        isLoading: true,
      });
    });

    it('takes health and resonators, in compass order from north, from the cached details', () => {
      detailsGet.returns(fullDetails());

      const data = statusbar.portal.getData(GUID);

      expect(detailsGet.calledWith(GUID)).to.be.true;
      expect(data.isLoading).to.be.false;
      expect(data.health).to.equal(50);
      expect(data.resonators).to.have.length(8);
      expect(data.resonators.map((reso) => reso.direction)).to.deep.equal(['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW']);
      expect(data.resonators[0]).to.deep.equal({ direction: 'N', level: 8, energy: 3000, maxEnergy: 6000, healthPct: 50, levelColor: window.COLORS_LVL[8] });
    });

    it('keeps the last data, as loading, while the portal is not on the map', () => {
      detailsGet.returns(fullDetails());
      const loaded = statusbar.portal.getData(GUID);
      delete window.portals[GUID];
      expect(statusbar.portal.getData(GUID)).to.deep.equal({ ...loaded, isLoading: true });
    });
  });

  describe('portal.render', () => {
    it('renders the default message without a portal, from the overridable templates', () => {
      expect(statusbar.portal.render(null)).to.equal(statusbar.portalTemplates.defaultMessage);
    });

    it('renders level, health, title and a slot for each resonator', () => {
      detailsGet.returns(fullDetails());
      const html = statusbar.portal.render(statusbar.portal.getData(GUID));
      expect(html).to.contain('L8').and.to.contain('50%').and.to.contain('Portal');
      expect(html.match(/class="resonator /g)).to.have.length(8);
    });
  });

  describe('an app with the status API', () => {
    let app;

    beforeEach(() => {
      app = { setPortalStatus: sinon.spy(), setMapStatus: sinon.spy(), setProgress: sinon.spy() };
      window.app = app;
      window.isApp = true;
    });

    it('gets the selected portal as separate arguments', () => {
      detailsGet.returns(fullDetails());
      statusbar.portal.update({ selectedPortalGuid: GUID });
      clock.tick(0);

      expect(app.setPortalStatus.calledOnce).to.be.true;
      const [guid, team, level, title, health, resonators, levelColor, isLoading] = app.setPortalStatus.firstCall.args;
      expect([guid, team, level, title, health, levelColor, isLoading]).to.deep.equal([GUID, 'E', 8, 'Portal', 50, window.COLORS_LVL[8], false]);
      expect(resonators).to.have.length(8);
    });

    it('gets nulls and isLoading=false when no portal is selected', () => {
      statusbar.portal.update();
      clock.tick(0);
      expect(app.setPortalStatus.calledOnceWithExactly(null, null, null, null, null, null, null, false)).to.be.true;
    });

    it('gets the map status as portal levels, map status and requests, and the progress', () => {
      IITC.map.tiles = { ...IITC.map.tiles, getDataZoomParameters: () => ({ hasPortals: false, minLinkLength: 2000 }) };
      IITC.map.request = { getStatus: () => ({ short: 'loading', long: null, progress: 0.5 }) };
      window.activeRequests = [1, 2];
      window.failedRequestCount = 1;

      statusbar.map.update();
      clock.tick(0);

      expect(app.setMapStatus.calledOnce).to.be.true;
      expect(app.setMapStatus.firstCall.args).to.deep.equal([
        { hasPortals: false, minLinkLength: 2000, formattedLength: '2km' },
        { short: 'loading', long: null, progress: 0.5, progressPercent: 50 },
        { active: 2, failed: 1, hasActive: true, hasFailed: true },
      ]);
      expect(app.setProgress.calledOnceWithExactly(0.5)).to.be.true;
    });

    it('sends at most one update per tick', () => {
      statusbar.portal.update();
      statusbar.portal.update();
      clock.tick(0);
      expect(app.setPortalStatus.calledOnce).to.be.true;
    });
  });
});
