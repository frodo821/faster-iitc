import { describe, it, beforeEach, afterEach } from 'mocha';
import { expect } from 'chai';
import sinon from 'sinon';

/* global IITC, L */
/* eslint-disable no-unused-expressions */

// the plugin makes window.plugin a function, as core has it, when it is not; the other specs keep theirs
const plugins = window.plugin || {};
await import('../../plugins/machina-tracker.js');
const machinaTracker = window.plugin.machinaTracker;
plugins.machinaTracker = machinaTracker;
window.plugin = plugins;
const NOW = 1_700_000_000_000;
const HOUR = 60 * 60 * 1000;

const portal = (name, latE6, lngE6) => ['PORTAL', { plain: name, name, address: '', team: 'MACHINA', latE6, lngE6 }];
const text = (plain) => ['TEXT', { plain }];
const player = (plain, team) => ['PLAYER', { plain, team }];
// "__MACHINA__ linked from A to B"
const linked = (time, from, to, team = 'MACHINA', guid = 'g' + time) => [
  guid,
  time,
  { plext: { plextType: 'SYSTEM_BROADCAST', markup: [player('__MACHINA__', team), text(' linked from '), from, text(' to '), to] } },
];

const A = portal('A', 50000000, 10000000);
const B = portal('B', 50001000, 10001000);
const C = portal('C', 50002000, 10002000);

const summary = () =>
  machinaTracker.events.map((event) => ({
    from: event.from.name,
    time: event.time,
    to: event.to.map((to) => [to.name, to.time]),
  }));

describe('machina-tracker', () => {
  let clock;

  beforeEach(() => {
    clock = sinon.useFakeTimers({ now: NOW });
    machinaTracker.events = [];
    machinaTracker.MACHINA_TRACKER_MAX_TIME = 8 * HOUR;
  });

  afterEach(() => {
    clock.restore();
    sinon.restore();
  });

  it('makes an event of a link message, from its first portal to its second', () => {
    const event = machinaTracker.createEvent(linked(NOW - 1000, A, B));

    expect(event.time).to.equal(NOW - 1000);
    expect(event.team).to.equal('MACHINA');
    expect(event.from.name).to.equal('A');
    expect(event.from.latLng).to.deep.equal(new L.LatLng(50, 10));
    expect(event.to).to.deep.equal([{ latLng: new L.LatLng(50.001, 10.001), name: 'B', time: NOW - 1000 }]);
    expect(machinaTracker.toLanLng({ latE6: 1500000, lngE6: -2500000 })).to.deep.equal(new L.LatLng(1.5, -2.5));
  });

  it('gathers the links of Machina from each portal, in time order and once each', () => {
    machinaTracker.processNewData({
      result: [
        linked(NOW - 2000, A, B),
        linked(NOW - 3000, A, C),
        linked(NOW - 3000, A, C, 'MACHINA', 'again'),
        linked(NOW - 1000, B, C, 'NEUTRAL'),
        // agents, old messages and messages without two portals are left out
        linked(NOW - 1000, C, A, 'ENLIGHTENED'),
        linked(NOW - 9 * HOUR, C, B),
        ['x', NOW, { plext: { plextType: 'SYSTEM_BROADCAST', markup: [player('__MACHINA__', 'MACHINA'), text(' destroyed a Resonator on '), A] } }],
      ],
    });

    expect(summary()).to.deep.equal([
      {
        from: 'A',
        time: NOW - 3000,
        to: [
          ['C', NOW - 3000],
          ['B', NOW - 2000],
        ],
      },
      { from: 'B', time: NOW - 1000, to: [['C', NOW - 1000]] },
    ]);
  });

  it('discards the links past the history length, and the portals left with none', () => {
    machinaTracker.processNewData({ result: [linked(NOW - 7 * HOUR, A, B), linked(NOW - HOUR, A, C), linked(NOW - 7 * HOUR, B, C)] });
    machinaTracker.MACHINA_TRACKER_MAX_TIME = 2 * HOUR;
    expect(machinaTracker.getLimit()).to.equal(NOW - 2 * HOUR);

    machinaTracker.discardOldData();

    expect(summary()).to.deep.equal([{ from: 'A', time: NOW - 7 * HOUR, to: [['C', NOW - HOUR]] }]);
  });

  it('greys out the layer below its zoom, and asks for COMM only above it', () => {
    document.body.innerHTML = '<div class="leaflet-control-layers-list"><label><span> Machina Tracker</span></label><label><span> Other</span></label></div>';
    const labels = document.querySelectorAll('label');
    // a browser rejects the :contains of jQuery in querySelectorAll, so jQuery matches it itself; jsdom takes it, and
    // matches nothing
    const querySelectorAll = document.querySelectorAll;
    sinon.stub(document, 'querySelectorAll').callsFake(function (selector) {
      if (selector.includes(':contains')) throw new SyntaxError(`not a valid selector: ${selector}`);
      return querySelectorAll.call(this, selector);
    });
    const background = sinon.stub();
    const savedChat = IITC.chat;
    IITC.chat = { backgroundChannelData: background };
    machinaTracker.drawnTraces = { clearLayers: sinon.stub() };
    window.map.getZoom = () => 8;

    try {
      machinaTracker.zoomListener();
      expect(labels[0].className).to.equal('disabled');
      expect(labels[0].getAttribute('data-popover')).to.equal('Zoom in to show those.');
      expect(labels[1].hasAttribute('class')).to.be.false;
      expect(machinaTracker.drawnTraces.clearLayers.calledOnce).to.be.true;
      expect(background.lastCall.args).to.deep.equal(['plugin.machinaTracker', 'all', false]);

      window.map.getZoom = () => 9;
      machinaTracker.zoomListener();
      expect(labels[0].className).to.equal('');
      expect(labels[0].hasAttribute('data-popover')).to.be.false;
      expect(background.lastCall.args).to.deep.equal(['plugin.machinaTracker', 'all', true]);
    } finally {
      IITC.chat = savedChat;
      delete window.map.getZoom;
      delete machinaTracker.drawnTraces;
      document.body.innerHTML = '';
    }
  });
});
