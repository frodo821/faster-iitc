import { describe, it, beforeEach, afterEach } from 'mocha';
import { expect } from 'chai';
import sinon from 'sinon';

/* global IITC, L */
/* eslint-disable no-unused-expressions */

window.plugin = window.plugin || {};
await import('../../plugins/player-activity-tracker.js');

const playerTracker = window.plugin.playerTracker;
const NOW = 1_700_000_000_000;
const MINUTE = 60 * 1000;

const portal = (name, latE6, lngE6) => ['PORTAL', { plain: name, name, address: name + ' street', team: 'NEUTRAL', latE6, lngE6 }];
const text = (plain) => ['TEXT', { plain }];
const player = (plain, team = 'ENLIGHTENED') => ['PLAYER', { plain, team }];
const message = (guid, time, markup) => [guid, time, { plext: { plextType: 'SYSTEM_BROADCAST', markup } }];

const A = portal('A', 50000000, 10000000);
const B = portal('B', 50001000, 10001000);
const C = portal('C', 50002000, 10002000);

// the events of a player, as name, time, positions and the guids of their messages
const eventsOf = (nick) => playerTracker.stored[nick].events.map((ev) => [ev.name, ev.time, ev.latlngs, ev.actions.map((action) => action.guid)]);

describe('player-activity-tracker', () => {
  let clock;

  beforeEach(() => {
    clock = sinon.useFakeTimers({ now: NOW });
    playerTracker.stored = {};
    window.PLAYER_TRACKER_MAX_TIME = 3 * 60 * MINUTE;
  });

  afterEach(() => {
    clock.restore();
    sinon.restore();
  });

  describe('processNewData', () => {
    it('keeps for each agent where they were, in time order', () => {
      playerTracker.processNewData({
        result: [
          message('m2', NOW - 2 * MINUTE, [player('alice'), text(' captured '), B]),
          message('m1', NOW - 5 * MINUTE, [player('alice'), text(' deployed a Resonator on '), A]),
          message('m3', NOW - 4 * MINUTE, [player('bob', 'RESISTANCE'), text(' linked '), C, text(' to '), A]),
        ],
      });

      expect(playerTracker.stored.alice.team).to.equal('ENLIGHTENED');
      expect(eventsOf('alice')).to.deep.equal([
        ['A', NOW - 5 * MINUTE, [[50, 10]], ['m1']],
        ['B', NOW - 2 * MINUTE, [[50.001, 10.001]], ['m2']],
      ]);
      expect(playerTracker.stored.alice.events[0].address).to.equal('A street');
      expect(playerTracker.stored.alice.events[0].actions[0]).to.deep.equal({
        guid: 'm1',
        time: NOW - 5 * MINUTE,
        markup: [player('alice'), text(' deployed a Resonator on '), A],
      });
      // a link is made at its first portal
      expect(playerTracker.stored.bob.team).to.equal('RESISTANCE');
      expect(eventsOf('bob')).to.deep.equal([['C', NOW - 4 * MINUTE, [[50.002, 10.002]], ['m3']]]);
    });

    it('joins the actions at one time and at one place, each message once', () => {
      playerTracker.processNewData({
        result: [
          message('m1', NOW - 5 * MINUTE, [player('alice'), text(' destroyed a Resonator on '), A]),
          message('m2', NOW - 5 * MINUTE, [player('alice'), text(' destroyed a Resonator on '), B]),
          message('m3', NOW - 3 * MINUTE, [player('alice'), text(' deployed a Resonator on '), B]),
          message('m3', NOW - 3 * MINUTE, [player('alice'), text(' deployed a Resonator on '), B]),
          message('m4', NOW - 4 * MINUTE, [player('alice'), text(' deployed a Resonator on '), A]),
        ],
      });

      // the event keeps its newest time, though an older action came later, and each position once
      expect(eventsOf('alice')).to.deep.equal([
        [
          'A',
          NOW - 3 * MINUTE,
          [
            [50, 10],
            [50.001, 10.001],
          ],
          ['m1', 'm2', 'm4', 'm3'],
        ],
      ]);
    });

    it('puts an action older than every event, somewhere else, first as an event of its own', () => {
      playerTracker.processNewData({ result: [message('m2', NOW - 3 * MINUTE, [player('alice'), text(' captured '), B])] });
      playerTracker.processNewData({ result: [message('m1', NOW - 9 * MINUTE, [player('alice'), text(' captured '), A])] });

      expect(eventsOf('alice')).to.deep.equal([
        ['A', NOW - 9 * MINUTE, [[50, 10]], ['m1']],
        ['B', NOW - 3 * MINUTE, [[50.001, 10.001]], ['m2']],
      ]);
    });

    it('changes nothing for a message seen before', () => {
      const m = message('m1', NOW - 5 * MINUTE, [player('alice'), text(' captured '), A]);
      playerTracker.processNewData({ result: [m] });
      playerTracker.processNewData({ result: [m] });

      expect(eventsOf('alice')).to.deep.equal([['A', NOW - 5 * MINUTE, [[50, 10]], ['m1']]]);
    });

    it('takes an older action at the place of the next event into that event', () => {
      playerTracker.processNewData({
        result: [
          message('m1', NOW - 9 * MINUTE, [player('alice'), text(' captured '), A]),
          message('m2', NOW - 3 * MINUTE, [player('alice'), text(' captured '), B]),
        ],
      });
      playerTracker.processNewData({ result: [message('m3', NOW - 5 * MINUTE, [player('alice'), text(' deployed a Resonator on '), B])] });

      expect(eventsOf('alice')).to.deep.equal([
        ['A', NOW - 9 * MINUTE, [[50, 10]], ['m1']],
        ['B', NOW - 3 * MINUTE, [[50.001, 10.001]], ['m3', 'm2']],
      ]);
    });

    it('skips old messages, destroyed links and fields, Machina, and messages without an agent or portal', () => {
      playerTracker.processNewData({
        result: [
          message('m1', NOW - 4 * 60 * MINUTE, [player('alice'), text(' captured '), A]),
          message('m2', NOW, [player('alice'), text(' destroyed the Link '), A, text(' to '), B]),
          message('m3', NOW, [player('alice'), text(' destroyed a Control Field @'), A]),
          message('m4', NOW, [text('Your Link '), A, text(' was destroyed by '), player('alice')]),
          message('m5', NOW, [player('__MACHINA__', 'MACHINA'), text(' captured '), A]),
          message('m6', NOW, [player('alice'), text(' has completed training')]),
          message('m7', NOW, [text('Drone returned to '), A]),
        ],
      });

      expect(playerTracker.stored).to.deep.equal({});
    });
  });

  it('discards the events past the history length, and the agents left with none', () => {
    playerTracker.stored = {
      alice: { team: 'ENLIGHTENED', events: [{ time: NOW - 4 * 60 * MINUTE }, { time: NOW - 60 * MINUTE }] },
      bob: { team: 'RESISTANCE', events: [{ time: NOW - 5 * 60 * MINUTE }] },
      carol: { team: 'RESISTANCE', events: [{ time: NOW - MINUTE }] },
    };
    expect(playerTracker.getLimit()).to.equal(NOW - 3 * 60 * MINUTE);

    playerTracker.discardOldData();

    expect(playerTracker.stored).to.deep.equal({
      alice: { team: 'ENLIGHTENED', events: [{ time: NOW - 60 * MINUTE }] },
      carol: { team: 'RESISTANCE', events: [{ time: NOW - MINUTE }] },
    });
  });

  it('adds an action once, in time order, also to an event without actions', () => {
    const ev = {};
    playerTracker.addAction(ev, { guid: 'b', time: 2 });
    playerTracker.addAction(ev, { guid: 'a', time: 1 });
    playerTracker.addAction(ev, { guid: 'b', time: 2 });
    expect(ev.actions).to.deep.equal([
      { guid: 'a', time: 1 },
      { guid: 'b', time: 2 },
    ]);
  });

  it('places an event at the middle of its positions, and tells whether it has one', () => {
    const ev = {
      latlngs: [
        [50, 10],
        [52, 12],
      ],
    };
    expect(playerTracker.getLatLngFromEvent(ev)).to.deep.equal(new L.LatLng(51, 11));
    expect(playerTracker.eventHasLatLng(ev, 52, 12)).to.be.true;
    expect(playerTracker.eventHasLatLng(ev, 52, 10)).to.be.false;
  });

  it('colours a portal link by the faction that held the portal, as the data or the newest message names it', () => {
    const at = { latlngs: [[50, 10]], name: 'A', address: 'A street' };
    const held = (team) => ['PORTAL', { ...A[1], team }];
    expect(playerTracker.portalLink({ ...at, team: 'RESISTANCE' }).className).to.equal('res');
    const ev = {
      ...at,
      actions: [
        { guid: 'a', time: 1, markup: [player('Alice'), text(' captured '), held('ENLIGHTENED')] },
        { guid: 'b', time: 2, markup: [player('Alice'), text(' deployed a Resonator on '), held('RESISTANCE'), text(' near '), held('ENLIGHTENED')] },
      ],
    };
    expect(playerTracker.portalLink(ev).className).to.equal('res');
    expect(playerTracker.portalLink(at).className).to.equal('');
    expect(playerTracker.portalLink(at).textContent).to.equal(IITC.comm.getChatPortalName(at));
  });

  it('finds an agent by any case of the name', () => {
    playerTracker.stored = { Alice: { team: 'ENLIGHTENED', events: [] } };
    expect(playerTracker.findUser('aLICE')).to.equal(playerTracker.stored.Alice);
    expect(playerTracker.findUser('bob')).to.be.false;
  });

  it('moves the dashes one step along in each frame', () => {
    expect(playerTracker.PATH_FRAMES).to.deep.equal([
      '7,6',
      '0,1,7,5',
      '0,2,7,4',
      '0,3,7,3',
      '0,4,7,2',
      '0,5,7,1',
      '0,6,7,0',
      '1,6,6,0',
      '2,6,5,0',
      '3,6,4,0',
      '4,6,3,0',
      '5,6,2,0',
      '6,6,1,0',
    ]);
  });

  it('offers the agents whose name has the term as search results', () => {
    playerTracker.stored = {
      Alice: { team: 'ENLIGHTENED', events: [{ time: NOW - MINUTE, latlngs: [[50, 10]] }] },
      Malice: { team: 'RESISTANCE', events: [{ time: NOW - MINUTE, latlngs: [[51, 11]] }] },
      bob: { team: 'RESISTANCE', events: [{ time: NOW, latlngs: [[52, 12]] }] },
    };
    const savedFormat = IITC.utils.formatTimestamp;
    IITC.utils.formatTimestamp = (time) => `at ${time}`;
    const savedGetTeam = window.getTeam;
    window.getTeam = (data) => window.teamStringToId(data.team);
    const results = [];

    try {
      playerTracker.onSearch({ term: '@ALI', addResult: (result) => results.push(result) });
    } finally {
      IITC.utils.formatTimestamp = savedFormat;
      window.getTeam = savedGetTeam;
    }

    expect(results.map(({ title, nickname, description, position }) => ({ title, nickname, description, position }))).to.deep.equal([
      {
        title: '<mark class="nickname help enl">Alice</mark>',
        nickname: 'Alice',
        description: `ENL, last seen at ${NOW - MINUTE}`,
        position: new L.LatLng(50, 10),
      },
      {
        title: '<mark class="nickname help res">Malice</mark>',
        nickname: 'Malice',
        description: `RES, last seen at ${NOW - MINUTE}`,
        position: new L.LatLng(51, 11),
      },
    ]);
    expect(results[0].onSelected).to.equal(playerTracker.onSearchResultSelected);
  });

  it('greys out its layers below its zoom, and asks for COMM only above it', () => {
    document.body.innerHTML =
      '<div><label><input class="leaflet-control-layers-selector"><span> Player Tracker Resistance</span></label>' +
      '<label><input class="leaflet-control-layers-selector"><span> Player Tracker Enlightened</span></label>' +
      '<label><input class="leaflet-control-layers-selector"><span> Other</span></label>' +
      '<div><span> Player Tracker</span></div></div>';
    const [res, enl, other, notLayer] = document.querySelectorAll('label, div > div');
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
    playerTracker.drawnTracesEnl = { clearLayers: sinon.stub() };
    playerTracker.drawnTracesRes = { clearLayers: sinon.stub() };
    window.map.getZoom = () => 8;

    try {
      playerTracker.zoomListener();
      for (const label of [res, enl]) {
        expect(label.className).to.equal('disabled');
        expect(label.getAttribute('data-popover')).to.equal('Zoom in to show those.');
      }
      expect(other.hasAttribute('class')).to.be.false;
      expect(notLayer.hasAttribute('class')).to.be.false;
      expect(playerTracker.drawnTracesEnl.clearLayers.calledOnce).to.be.true;
      expect(playerTracker.drawnTracesRes.clearLayers.calledOnce).to.be.true;
      expect(background.lastCall.args).to.deep.equal(['plugin.playerTracker', 'all', false]);

      window.map.getZoom = () => 9;
      playerTracker.zoomListener();
      expect(res.className).to.equal('');
      expect(res.hasAttribute('data-popover')).to.be.false;
      expect(background.lastCall.args).to.deep.equal(['plugin.playerTracker', 'all', true]);
    } finally {
      IITC.chat = savedChat;
      delete window.map.getZoom;
      delete playerTracker.drawnTracesEnl;
      delete playerTracker.drawnTracesRes;
      document.body.innerHTML = '';
    }
  });
});
