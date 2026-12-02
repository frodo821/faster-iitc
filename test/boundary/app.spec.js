import { describe, it, before, after, beforeEach, afterEach } from 'mocha';
import { expect } from 'chai';
import sinon from 'sinon';

/* global IITC */
/* eslint-disable no-unused-expressions */

/**
 * Boundary of the app integration: what IITC does when it runs in the IITC app, which gives it the bridge
 * `app` (formerly `android`): window.isApp, window.app, window.useAppPanes, and what the app gets called with
 * from the hooks, the dialogs, the layer chooser, the permalink and the share link.
 * Baseline: upstream (see ./deviations.js).
 */

const METHODS = [
  'addPane',
  'showZoom',
  'setLayers',
  'dialogOpened',
  'dialogFocused',
  'spinnerEnabled',
  'switchToPane',
  'setMapDarkMode',
  'copy',
  'intentPosLink',
  'setPermalink',
  'bootFinished',
];

let bridge;
let hooks;
let mapHandlers;
let saved;

describe('boundary: app', () => {
  before(async () => {
    saved = { app: globalThis.app, window: { ...window }, IITC: { ...IITC } };
    bridge = Object.fromEntries(METHODS.map((name) => [name, sinon.spy()]));
    bridge.showZoom = sinon.stub().returns(false);
    // the app puts its bridge on the page before IITC runs (window is not the global object here)
    globalThis.app = bridge;
    window.app = bridge;
    await import('../../core/code/app.js');
  });

  after(() => {
    if (saved.app === undefined) delete globalThis.app;
    else globalThis.app = saved.app;
    for (const key of Object.keys(window)) if (!(key in saved.window)) delete window[key];
    Object.assign(window, saved.window);
    Object.assign(IITC, saved.IITC);
  });

  beforeEach(() => {
    Object.values(bridge).forEach((spy) => spy.resetHistory());
    hooks = {};
    mapHandlers = {};
    window.addHook = (event, callback) => (hooks[event] ||= []).push(callback);
    window.map = {
      getZoom: () => 15,
      getCenter: () => ({ lat: 1.5, lng: 2.5 }),
      on: (event, callback) => (mapHandlers[event] ||= []).push(callback),
    };
    IITC.utils = { ...saved.IITC.utils, isSmartphone: () => true };
    IITC.map = { ...saved.IITC.map, options: {} };
    IITC.portal = { ...saved.IITC.portal, display: { makePermalink: sinon.stub().returns('https://intel.ingress.com/?ll=1,2') } };
    window.LayerChooser = { prototype: { setLabel: sinon.stub().returns('label set') }, include: sinon.spy() };
    document.body.innerHTML = '';
  });

  afterEach(() => {
    sinon.restore();
    $(document.body).off();
    document.body.innerHTML = '';
  });

  describe('the globals', () => {
    it('tells it runs in the app, and gives the bridge as window.app and window.android', () => {
      expect(window.isApp).to.be.true;
      expect(window.app).to.equal(bridge);
      expect(window.android).to.equal(bridge);
    });

    it('uses the panes of the app on a smartphone, when the app offers them', () => {
      expect(window.useAppPanes()).to.be.true;
      expect(window.useAndroidPanes).to.equal(window.useAppPanes);
      IITC.utils.isSmartphone = () => false;
      expect(window.useAppPanes()).to.be.false;
    });

    it('keeps the deprecated window.requestFile', () => {
      expect(window.requestFile).to.be.a('function');
    });
  });

  describe('runOnAppBeforeBoot', () => {
    it('takes the zoom control setting from the app', () => {
      window.runOnAppBeforeBoot();
      expect(IITC.map.options.zoomControl).to.be.false;
    });

    it('tells the app of the current pane, and of the theme of the base layer', () => {
      window.runOnAppBeforeBoot();
      hooks.paneChanged.forEach((f) => f('info'));
      expect(bridge.switchToPane.calledOnceWithExactly('info')).to.be.true;
      hooks.baseLayerChanged.forEach((f) => f({ name: 'x', isDark: false }));
      expect(bridge.setMapDarkMode.calledOnceWithExactly(false)).to.be.true;
    });

    it('tells the app of dialogs opened, closed and focused, by their id', () => {
      window.runOnAppBeforeBoot();
      const dialog = $('<div>').data('id', 'dialog-test').appendTo(document.body);
      dialog.trigger('dialogopen');
      dialog.trigger('dialogfocus');
      dialog.trigger('dialogclose');
      expect(bridge.dialogOpened.args).to.deep.equal([
        ['dialog-test', true],
        ['dialog-test', false],
      ]);
      expect(bridge.dialogFocused.args).to.deep.equal([['dialog-test']]);
    });

    it('tells the app a select is opened, on a click and on the click of a plugin through jQuery', () => {
      window.runOnAppBeforeBoot();
      document.body.innerHTML = '<div><select id="s"><option>a</option></select></div><div id="other"></div>';
      // counted from before: listeners on the body of earlier tests may stay
      const count = () => bridge.spinnerEnabled.callCount;
      document.getElementById('s').dispatchEvent(new document.defaultView.MouseEvent('click', { bubbles: true }));
      expect(count()).to.be.above(0);
      expect(bridge.spinnerEnabled.alwaysCalledWithExactly(true)).to.be.true;
      const afterClick = count();
      $('#s').trigger('click');
      expect(count()).to.be.above(afterClick);
      const afterTrigger = count();
      document.getElementById('other').dispatchEvent(new document.defaultView.MouseEvent('click', { bubbles: true }));
      expect(count()).to.equal(afterTrigger);
    });

    it('copies through the app', () => {
      window.runOnAppBeforeBoot();
      expect(window.androidCopy('text')).to.be.false;
      expect(bridge.copy.calledOnceWithExactly('text')).to.be.true;
    });

    it('replaces the portal links with one share link handled by the app', () => {
      window.runOnAppBeforeBoot();
      document.body.innerHTML = '<div class="linkdetails"></div>';
      IITC.portal.display.renderUrl(1, 2, 'Portal', 'guid');
      const link = document.querySelector('.linkdetails > aside > a');
      expect(link.textContent).to.equal('Share portal');
      $(link).trigger('click');
      expect(bridge.intentPosLink.calledOnceWithExactly(1, 2, 15, 'Portal', true, 'guid')).to.be.true;
      link.dispatchEvent(new document.defaultView.MouseEvent('click', { bubbles: true }));
      expect(bridge.intentPosLink.calledTwice).to.be.true;
    });

    it('sends the layers of the layer chooser to the app, once in a second at most', () => {
      const clock = sinon.useFakeTimers();
      const setLabel = window.LayerChooser.prototype.setLabel;
      window.runOnAppBeforeBoot();
      expect(window.LayerChooser.include.calledOnce).to.be.true;
      const added = window.LayerChooser.include.firstCall.args[0];
      expect(added).to.have.keys('_setAppLayers', 'setLabel', '_update');

      const chooser = {
        ...added,
        getLayers: () => ({ baseLayers: [{ layerId: 0, name: 'B', active: true }], overlayLayers: [{ layerId: 1, name: 'O', active: false }] }),
      };
      expect(chooser.setLabel('layer', 'label')).to.equal('label set');
      expect(setLabel.calledOnceWithExactly('layer', 'label')).to.be.true;
      chooser.setLabel('layer', 'label');
      expect(bridge.setLayers.called).to.be.false;
      clock.tick(1000);
      expect(bridge.setLayers.calledOnceWithExactly('[{"layerId":0,"name":"B","active":true}]', '[{"layerId":1,"name":"O","active":false}]')).to.be.true;
    });
  });

  describe('runOnAppAfterBoot', () => {
    it('shares the map view through the app on a click on the permalink', () => {
      document.body.innerHTML = '<a id="permalink" href="#">Permalink</a>';
      window.runOnAppAfterBoot();
      const event = $.Event('click');
      $('#permalink').trigger(event);
      expect(event.isDefaultPrevented()).to.be.true;
      expect(bridge.intentPosLink.calledOnceWithExactly(1.5, 2.5, 15, 'Selected map view', false)).to.be.true;
    });

    it('sends the permalink to the app when the map moves or a portal is selected', () => {
      window.runOnAppAfterBoot();
      mapHandlers.moveend.forEach((f) => f());
      hooks.portalSelected.forEach((f) => f({}));
      expect(bridge.setPermalink.args).to.deep.equal([['https://intel.ingress.com/?ll=1,2'], ['https://intel.ingress.com/?ll=1,2']]);
      expect(IITC.portal.display.makePermalink.firstCall.args[1]).to.deep.equal({ fullURL: true, includeMapView: true });
    });

    it('hides the layer chooser, which the app shows instead, and tells the app boot finished', () => {
      document.body.innerHTML = '<div class="leaflet-control-layers"></div>';
      window.runOnAppAfterBoot();
      expect($('.leaflet-control-layers').is(':hidden')).to.be.true;
      expect(bridge.bootFinished.calledOnce).to.be.true;
    });
  });
});
