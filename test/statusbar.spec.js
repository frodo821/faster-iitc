import { describe, it, before, beforeEach, afterEach } from 'mocha';
import { expect } from 'chai';
import sinon from 'sinon';

/* global IITC */
/* eslint-disable no-unused-expressions */

/**
 * The status bar where the fork goes beyond upstream (test/boundary/statusbar.spec.js has the rest): the status as
 * JSON for the native bottom bar of the app (app.setPortalStatusJson, app.setMapStatusJson), and what init sets up
 * for each kind of app.
 */

let statusbar;

before(async () => {
  await import('../core/code/utils.js');
  await import('../core/code/map.js');
  await import('../core/code/map_cache.js');
  await import('../core/code/portal.js');
  await import('../core/code/portal_details.js');
  // a module of its own, as other suites replace IITC.statusbar with stubs as they load
  const replaced = IITC.statusbar;
  await import('../core/code/statusbar.js?fork');
  statusbar = IITC.statusbar;
  IITC.statusbar = replaced;
});

const GUID = 'statusbar-json-portal';

describe('IITC.statusbar', () => {
  let saved;
  let clock;
  let hooks;

  beforeEach(() => {
    saved = {
      statusbar: IITC.statusbar,
      utils: IITC.utils,
      window: { ...window },
      mapRequest: IITC.map.request,
      tiles: IITC.map.tiles,
    };
    IITC.statusbar = statusbar;
    clock = sinon.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    hooks = {};
    window.addHook = (event, callback) => (hooks[event] ||= []).push(callback);
    window.portals = { [GUID]: { options: { data: { guid: GUID, title: 'Portal', team: 'R', level: 3, health: 80 } } } };
    sinon.stub(IITC.portal.details, 'get').returns(undefined);
    statusbar.portal._lastSentData = null;
    statusbar.portal._mobileinfoElement = null;
    statusbar.map._innerstatusElement = null;
    document.body.innerHTML = '<div id="updatestatus"><div id="innerstatus"></div></div>';
  });

  afterEach(() => {
    clock.restore();
    sinon.restore();
    for (const key of Object.keys(window)) if (!(key in saved.window)) delete window[key];
    Object.assign(window, saved.window);
    IITC.statusbar = saved.statusbar;
    IITC.utils = saved.utils;
    IITC.map.request = saved.mapRequest;
    IITC.map.tiles = saved.tiles;
    document.body.innerHTML = '';
  });

  const smartphone = (value) => {
    IITC.utils = { ...saved.utils, isSmartphone: () => value };
  };

  describe('the app API', () => {
    it('counts the JSON form of either status as the API of the app', () => {
      window.isApp = true;
      window.app = { setPortalStatusJson() {} };
      expect(statusbar.hasAppPortalApi()).to.be.true;
      expect(statusbar.hasAppMapApi()).to.be.false;
      window.app = { setMapStatusJson() {} };
      expect(statusbar.hasAppPortalApi()).to.be.false;
      expect(statusbar.hasAppMapApi()).to.be.true;
      window.isApp = false;
      expect(statusbar.hasAppMapApi()).to.be.false;
    });

    it('sends the selected portal as JSON, before the separate arguments, and null when none is selected', () => {
      window.isApp = true;
      window.app = { setPortalStatusJson: sinon.spy(), setPortalStatus: sinon.spy() };
      statusbar.portal.update({ selectedPortalGuid: GUID });
      clock.tick(0);
      const sent = JSON.parse(window.app.setPortalStatusJson.firstCall.args[0]);
      expect(sent).to.include({ guid: GUID, team: 'R', level: 3, title: 'Portal', health: 80, isLoading: true, isNeutral: false });
      expect(window.app.setPortalStatus.called).to.be.false;

      statusbar.portal.update();
      clock.tick(0);
      expect(window.app.setPortalStatusJson.secondCall.args).to.deep.equal(['null']);
    });

    it('sends the map status as JSON, before the separate arguments', () => {
      window.isApp = true;
      window.app = { setMapStatusJson: sinon.spy(), setMapStatus: sinon.spy() };
      IITC.map.tiles = { ...saved.tiles, getDataZoomParameters: () => ({ hasPortals: true, minLinkLength: 0 }) };
      IITC.map.request = { getStatus: () => ({ short: 'done', long: 'all done', progress: 1 }) };
      window.activeRequests = [];
      window.failedRequestCount = 0;
      statusbar.showHtmlMapInfo = false;

      statusbar.map.update();
      clock.tick(0);

      expect(window.app.setMapStatus.called).to.be.false;
      expect(JSON.parse(window.app.setMapStatusJson.firstCall.args[0])).to.deep.equal({
        portalLevels: { hasPortals: true, minLinkLength: 0, formattedLength: '0m' },
        mapStatus: { short: 'done', long: 'all done', progress: 1, progressPercent: 100 },
        requests: { active: 0, failed: 0, hasActive: false, hasFailed: false },
      });
    });
  });

  describe('init', () => {
    it('adds the portal info on a smartphone browser, and keeps the map status', () => {
      smartphone(true);
      window.isApp = false;
      statusbar.init();
      clock.tick(0);
      const info = document.querySelector('#updatestatus > #mobileinfo:first-child');
      expect(info).to.not.be.null;
      expect(info.getAttribute('onclick')).to.equal("show('info')");
      expect(info.innerHTML).to.equal(statusbar.portalTemplates.defaultMessage);
      expect(document.getElementById('innerstatus').style.display).to.equal('');
      expect(document.getElementById('updatestatus').classList.contains('ghost')).to.be.false;
    });

    it('leaves the portal info to the app with a portal API, and the map status with a map API', () => {
      smartphone(true);
      window.isApp = true;
      window.app = { setPortalStatusJson() {}, setMapStatusJson() {} };
      statusbar.init();
      expect(document.getElementById('mobileinfo')).to.be.null;
      expect(document.getElementById('innerstatus').style.display).to.equal('none');
      expect(document.getElementById('updatestatus').classList.contains('ghost')).to.be.true;
      expect(statusbar.showHtmlPortalInfo).to.be.false;
      expect(statusbar.showHtmlMapInfo).to.be.false;
    });

    it('shows no portal info on the desktop', () => {
      smartphone(false);
      window.isApp = false;
      statusbar.init();
      expect(document.getElementById('mobileinfo')).to.be.null;
      expect(document.getElementById('updatestatus').classList.contains('ghost')).to.be.false;
    });

    it('updates the portal on portalSelected, and on the details of the selected portal', () => {
      smartphone(false);
      window.isApp = false;
      statusbar.init();
      const update = sinon.stub(statusbar.portal, 'update');
      hooks.portalSelected.forEach((f) => f({ selectedPortalGuid: GUID }));
      expect(update.lastCall.args).to.deep.equal([{ selectedPortalGuid: GUID }]);
      window.selectedPortal = GUID;
      hooks.portalDetailLoaded.forEach((f) => f({ guid: 'other', success: true }));
      hooks.portalDetailLoaded.forEach((f) => f({ guid: GUID, success: false }));
      expect(update.calledOnce).to.be.true;
      hooks.portalDetailLoaded.forEach((f) => f({ guid: GUID, success: true }));
      expect(update.lastCall.args).to.deep.equal([{ selectedPortalGuid: GUID }]);
    });

    it('marks the portal info as loading until the details come', () => {
      smartphone(true);
      window.isApp = false;
      statusbar.init();
      statusbar.portal.update({ selectedPortalGuid: GUID });
      clock.tick(0);
      expect(document.getElementById('mobileinfo').classList.contains('loading')).to.be.true;
    });
  });

  describe('show and hide', () => {
    it('show and hide the status bar', () => {
      statusbar.hide();
      expect(document.getElementById('updatestatus').style.display).to.equal('none');
      statusbar.show();
      expect(document.getElementById('updatestatus').style.display).to.equal('');
    });
  });

  describe('renderTemplate', () => {
    it('fills each placeholder once, with nothing for null and undefined', () => {
      expect(statusbar.renderTemplate('{{ a }}-{{ b }}-{{ c }}-{{ a }}', { a: 1, b: null, c: undefined })).to.equal('1---{{ a }}');
    });
  });
});
