import { describe, it, before, after } from 'mocha';
import { expect } from 'chai';
import sinon from 'sinon';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';

/* global IITC */
/* eslint-disable no-unused-expressions */

/**
 * Boundary of the boot: the order in which core sets itself up and loads the plugins of window.bootPlugins by
 * their priority, window.bootPlugins.info (read by About IITC), a plugin that fails to start, window.iitcLoaded
 * and the iitcLoaded hook, and what boot adds to Leaflet and the page. The setup functions of the other modules
 * are stubs here that record their call.
 *
 * Real Leaflet runs here, in a DOM of its own. Baseline: upstream (see ./deviations.js).
 */

// a Leaflet of its own: boot changes L.Icon.Default and L.divIcon
const leaflet = () => {
  const dom = new JSDOM('<!DOCTYPE html><html><body></body></html>', { runScripts: 'outside-only' });
  dom.window.eval(readFileSync(new URL('../../core/external/leaflet-src.js', import.meta.url), 'utf8'));
  return dom.window.L;
};

const calls = [];
const record = (name) => () => calls.push(name);
const plugin = (name, priority, setup = record(`plugin ${name}`)) => {
  setup.info = { pluginId: name, script: { name } };
  if (priority) setup.priority = priority;
  return setup;
};

let state;
let L;
let failing;
let pluginState;

describe('boundary: boot', () => {
  before(async () => {
    L = leaflet();
    state = {
      window: { ...window },
      IITC: { ...IITC },
      L: globalThis.L,
    };
    globalThis.L = L;

    document.body.innerHTML =
      '<div class="leaflet-control-container"><div class="leaflet-top leaflet-left"><div id="c1"></div><div id="c2"></div><div id="c3"></div></div></div>';

    failing = plugin('failing', undefined, () => {
      calls.push('plugin failing');
      throw new Error('broken plugin');
    });
    pluginState = {};
    // not sorted: boot sorts them by priority, keeping the order within one
    window.bootPlugins = [
      plugin('low', 'low'),
      plugin('normal'),
      failing,
      plugin('number', 60),
      plugin('high', 'high'),
      plugin('boot', 'boot'),
      plugin('highest', 'highest', () => {
        calls.push('plugin highest');
        pluginState.iitcLoaded = window.iitcLoaded;
        pluginState.lastPriority = window.layerChooser._lastPriority;
      }),
      plugin('lowest', 'lowest'),
    ];
    window.script_info = { script: { version: 'test' } };

    Object.assign(IITC, {
      smartphone: { _runBeforeBoot: record('smartphone._runBeforeBoot'), _runAfterBoot: record('smartphone._runAfterBoot') },
      options: { get: () => false, _setupWindow: record('options._setupWindow') },
      map: {
        ...IITC.map,
        tooltipAnchors: { pinHead: [16, -28] },
        tiles: { setupParams: record('map.tiles.setupParams') },
        setup: () => {
          calls.push('map.setup');
          window.layerChooser = { _lastPriority: 0 };
          window.map = {};
        },
        initialize: record('map.initialize'),
      },
      popover: { setup: record('popover.setup') },
      chat: { setup: record('chat.setup') },
      portal: { ...IITC.portal, details: { setup: record('portal.details.setup') } },
      about: { setup: record('about.setup') },
      statusbar: { init: record('statusbar.init') },
    });
    Object.assign(window, {
      runOnAppBeforeBoot: record('runOnAppBeforeBoot'),
      runOnAppAfterBoot: record('runOnAppAfterBoot'),
      setupDialogs: record('setupDialogs'),
      extractFromStock: record('extractFromStock'),
      setupIdle: record('setupIdle'),
      ornaments: { setup: record('ornaments.setup') },
      updateGameScore: record('updateGameScore'),
      search: { setup: record('search.setup') },
      setupRedeem: record('setupRedeem'),
      setupSidebar: record('setupSidebar'),
      runHooks: (event) => calls.push(`hook ${event}:${window.iitcLoaded}`),
      iitcLoaded: false,
    });

    // boot waits for the page to load
    let onLoad;
    window.addEventListener = (type, listener) => {
      if (type === 'load') onLoad = listener;
    };
    // the build puts the external libraries where boot.js has its templates; here they stay strings, and the module
    // the canvas markers library would fill in is an object without `exports`
    Object.defineProperty(Object.prototype, 'exports', { value: () => 'CanvasIconLayer', configurable: true, writable: true });
    try {
      await import('../../core/code/boot.js');
    } finally {
      delete Object.prototype.exports;
    }
    // defined by boot.js itself
    window.setupOMS = record('setupOMS');

    if (document.readyState !== 'complete') onLoad();
    await new Promise((resolve) => setTimeout(resolve, 10));
  });

  after(() => {
    for (const key of Object.keys(window)) if (!(key in state.window)) delete window[key];
    Object.assign(window, state.window);
    for (const key of Object.keys(IITC)) if (!(key in state.IITC)) delete IITC[key];
    Object.assign(IITC, state.IITC);
    globalThis.L = state.L;
    document.body.innerHTML = '';
    sinon.restore();
  });

  it('sets core up in its order, loading plugins of priority boot first and the others after core', () => {
    expect(calls).to.deep.equal([
      'smartphone._runBeforeBoot',
      'runOnAppBeforeBoot',
      'plugin boot',
      'setupDialogs',
      'extractFromStock',
      'setupIdle',
      'map.tiles.setupParams',
      'map.setup',
      'setupOMS',
      'ornaments.setup',
      'popover.setup',
      'chat.setup',
      'updateGameScore',
      'search.setup',
      'portal.details.setup',
      'setupRedeem',
      'setupSidebar',
      'options._setupWindow',
      'about.setup',
      'statusbar.init',
      'plugin highest',
      'plugin high',
      'plugin normal',
      'plugin failing',
      'plugin number',
      'plugin low',
      'plugin lowest',
      'smartphone._runAfterBoot',
      'runOnAppAfterBoot',
      'map.initialize',
      'hook iitcLoaded:true',
    ]);
  });

  it('runs the plugins before window.iitcLoaded is set, with their overlays sorted after the ones of core', () => {
    expect(pluginState.iitcLoaded).to.be.false;
    expect(pluginState.lastPriority).to.equal(1000);
    expect(window.iitcLoaded).to.be.true;
  });

  it('empties window.bootPlugins, and keeps the info of each plugin started in bootPlugins.info, in the order started', () => {
    expect(window.bootPlugins).to.be.an('array').with.length(0);
    expect(window.bootPlugins.info.map((info) => info.pluginId)).to.deep.equal(['boot', 'highest', 'high', 'normal', 'failing', 'number', 'low', 'lowest']);
  });

  it('keeps the error of a plugin that fails to start in its info, and goes on', () => {
    const info = window.bootPlugins.info.find((i) => i.pluginId === 'failing');
    expect(info).to.equal(failing.info);
    expect(info.error).to.be.an('error').with.property('message', 'broken plugin');
  });

  it('stacks the controls of the top left corner, the first on top', () => {
    expect(['c1', 'c2', 'c3'].map((id) => document.getElementById(id).style.zIndex)).to.deep.equal(['10100', '10099', '10098']);
  });

  it('adds the marker symbol to the page for svg markers to use', () => {
    const symbol = document.querySelector('svg > symbol#marker-icon');
    expect(symbol).to.not.be.null;
    expect(symbol.getAttribute('viewBox')).to.equal('0 0 25 41');
    expect(symbol.querySelectorAll('path')).to.have.length(4);
  });

  it('adds L.DivIcon.ColoredSvg and the factories of the divIcons to Leaflet', () => {
    expect(L.DivIcon.ColoredSvg.prototype).to.be.instanceOf(L.DivIcon);
    const icon = new L.DivIcon.ColoredSvg('#123456');
    expect(icon.options.color).to.equal('#123456');
    expect(icon.options.html).to.equal('<svg style="fill: #123456"><use xlink:href="#marker-icon"/></svg>');
    expect(icon.options.tooltipAnchor).to.deep.equal([16, -28]);
    expect(new L.DivIcon.ColoredSvg().options.color).to.equal('#a24ac3');
    expect(L.divIcon({ html: 'x' })).to.be.instanceOf(L.DivIcon);
    expect(L.divIcon.coloredSvg('red')).to.be.instanceOf(L.DivIcon.ColoredSvg);
  });

  it('sets the marker images of L.Icon.Default', () => {
    expect(L.Icon.Default.prototype.options.iconUrl).to.contain('marker-ingress.png');
    expect(L.Icon.Default.prototype.options.iconRetinaUrl).to.contain('marker-ingress-2x.png');
    expect(L.Icon.Default.prototype.options.shadowUrl).to.contain('marker-shadow.png');
    expect(L.Icon.Default.imagePath).to.equal(' ');
  });

  it('loads the canvas icon layer into L.CanvasIconLayer', () => {
    expect(L.CanvasIconLayer).to.equal('CanvasIconLayer');
  });

  describe('spiderfier', () => {
    it('lets markers register with window.oms, now or when they are added', () => {
      const oms = { addMarker: sinon.spy(), removeMarker: sinon.spy() };
      const saved = window.oms;
      window.oms = oms;
      try {
        const map = new L.Map(document.createElement('div')).setView([0, 0], 1);
        const marker = L.marker([0, 0]);
        window.registerMarkerForOMS(marker);
        expect(oms.addMarker.called).to.be.false;
        marker.addTo(map);
        expect(oms.addMarker.calledOnceWith(marker)).to.be.true;
        marker.remove();
        expect(oms.removeMarker.calledOnceWith(marker)).to.be.true;
        const added = L.marker([0, 0]).addTo(map);
        window.registerMarkerForOMS(added);
        expect(oms.addMarker.calledWith(added)).to.be.true;
      } finally {
        window.oms = saved;
      }
    });
  });
});
