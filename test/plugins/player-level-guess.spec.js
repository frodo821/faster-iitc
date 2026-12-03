import { describe, it, before, after, beforeEach, afterEach } from 'mocha';
import { expect } from 'chai';
import sinon from 'sinon';

/* global IITC, L */
/* eslint-disable no-unused-expressions */

window.plugin = window.plugin || {};
await import('../../plugins/player-level-guess.js');

const guess = window.plugin.guessPlayerLevels;
const KEY = 'plugin-guess-player-levels';

const reso = (owner, level) => ({ owner, level, energy: 1000 });
const text = (plain) => ['TEXT', { plain }];
const player = (plain, team = 'ENLIGHTENED') => ['PLAYER', { plain, team }];
const portal = (latE6, lngE6) => ['PORTAL', { name: 'P', address: 'A', latE6, lngE6, team: 'NEUTRAL', plain: 'P' }];
const message = (time, plextType, markup) => ['guid' + time, time, { plext: { plextType, markup } }];

describe('player-level-guess', () => {
  let clock;

  before(() => {
    // the haversine distance of Leaflet, which the stub LatLng lacks
    L.LatLng.prototype.distanceTo = function (other) {
      const [lat, lng] = Array.isArray(other) ? other : [other.lat, other.lng];
      const rad = Math.PI / 180;
      const sinDLat = Math.sin(((lat - this.lat) * rad) / 2);
      const sinDLon = Math.sin(((lng - this.lng) * rad) / 2);
      const a = sinDLat * sinDLat + Math.cos(this.lat * rad) * Math.cos(lat * rad) * sinDLon * sinDLon;
      return 6371000 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    };
  });

  after(() => {
    delete L.LatLng.prototype.distanceTo;
  });

  beforeEach(() => {
    localStorage.clear();
    clock = sinon.useFakeTimers({ now: 1_000_000_000_000 });
    guess._nameToLevelCache = {};
    guess._localStorageLastUpdate = 0;
    window.MAX_PORTAL_LEVEL = 8;
  });

  afterEach(() => {
    clock.restore();
    sinon.restore();
  });

  describe('stored levels', () => {
    it('stores each player under #nick, a little later, as min and guessed level', () => {
      guess.savePlayerLevel('alice', 5, true);
      guess.savePlayerLevel('bob', 6, false);
      expect(localStorage.getItem(KEY)).to.be.null;

      clock.tick(500);
      expect(JSON.parse(localStorage.getItem(KEY))).to.deep.equal({
        '#alice': { min: 5, guessed: 5 },
        '#bob': { min: 1, guessed: 6 },
      });
    });

    it('only raises a level', () => {
      guess.savePlayerLevel('alice', 5, true);
      guess.savePlayerLevel('alice', 3, true);
      guess.savePlayerLevel('alice', 4, false);
      expect(guess.fetchLevelDetailsByPlayer('alice')).to.deep.equal({ min: 5, guessed: 5 });

      guess.savePlayerLevel('alice', 7, false);
      guess.savePlayerLevel('alice', 6, true);
      expect(guess.fetchLevelDetailsByPlayer('alice')).to.deep.equal({ min: 6, guessed: 7 });
      expect(guess.fetchLevelByPlayer('alice')).to.equal(7);
    });

    it('reads stored levels, including a bare number of older versions, and defaults to 1', () => {
      localStorage.setItem(KEY, JSON.stringify({ '#alice': 4, '#bob': { min: 3, guessed: 5 }, '#constructor': { min: 2, guessed: 2 } }));

      expect(guess.fetchLevelByPlayer('alice')).to.equal(4);
      expect(guess.fetchLevelDetailsByPlayer('alice')).to.deep.equal({ min: 1, guessed: 4 });
      expect(guess.fetchLevelByPlayer('bob')).to.equal(5);
      expect(guess.fetchLevelDetailsByPlayer('bob')).to.deep.equal({ min: 3, guessed: 5 });
      expect(guess.fetchLevelDetailsByPlayer('constructor')).to.deep.equal({ min: 2, guessed: 2 });
      expect(guess.fetchLevelByPlayer('carol')).to.equal(1);
      expect(guess.fetchLevelDetailsByPlayer('carol')).to.deep.equal({ min: 1, guessed: 1 });
    });

    it('reads the storage again only after 10 seconds', () => {
      localStorage.setItem(KEY, JSON.stringify({ '#alice': { min: 3, guessed: 3 } }));
      expect(guess.fetchLevelByPlayer('alice')).to.equal(3);

      localStorage.setItem(KEY, JSON.stringify({ '#alice': { min: 3, guessed: 3 }, '#bob': { min: 4, guessed: 4 } }));
      expect(guess.fetchLevelByPlayer('bob')).to.equal(1);
      clock.tick(10001);
      expect(guess.fetchLevelByPlayer('bob')).to.equal(4);
    });

    it('keeps what it has when the storage does not parse', () => {
      guess._nameToLevelCache = { '#alice': { min: 2, guessed: 2 } };
      localStorage.setItem(KEY, '{');
      expect(guess._loadLevels()).to.deep.equal({ '#alice': { min: 2, guessed: 2 } });
    });
  });

  describe('extractPortalData', () => {
    const details = (owner, resonators, mods = []) => ({ success: true, details: { owner, resonators, mods } });

    it('takes the highest resonator of other players as their least level, and of the owner as a guess', () => {
      guess.extractPortalData(details('owner', [reso('owner', 7), reso('owner', 6), reso('alice', 8), reso('alice', 5), null, reso('bob', 4)]));

      expect(guess.fetchLevelDetailsByPlayer('owner')).to.deep.equal({ min: 1, guessed: 7 });
      expect(guess.fetchLevelDetailsByPlayer('alice')).to.deep.equal({ min: 8, guessed: 8 });
      expect(guess.fetchLevelDetailsByPlayer('bob')).to.deep.equal({ min: 4, guessed: 4 });
    });

    it('ignores an owner with more than two mods, and impossible deployments', () => {
      const mods = [{ owner: 'owner' }, { owner: 'owner' }, { owner: 'owner' }, null];
      guess.extractPortalData(details('owner', [reso('owner', 7), reso('alice', 8), reso('alice', 8), reso('bob', 6)], mods));

      expect(guess.fetchLevelDetailsByPlayer('owner')).to.deep.equal({ min: 1, guessed: 1 });
      expect(guess.fetchLevelDetailsByPlayer('alice')).to.deep.equal({ min: 1, guessed: 1 });
      expect(guess.fetchLevelDetailsByPlayer('bob')).to.deep.equal({ min: 6, guessed: 6 });
    });

    it('does nothing for a failed request', () => {
      guess.extractPortalData({ success: false });
      expect(guess._nameToLevelCache).to.deep.equal({});
    });
  });

  describe('extractChatData', () => {
    it('takes the level of a deployed resonator', () => {
      guess.extractChatData({
        result: [message(1, 'SYSTEM_BROADCAST', [player('alice'), text(' deployed an '), text('L6'), text(' Resonator on '), portal(1, 1)])],
      });
      expect(guess.fetchLevelDetailsByPlayer('alice')).to.deep.equal({ min: 6, guessed: 6 });
    });

    it('takes a least level from the range of attacks at one time', () => {
      // ~360m apart: ~180m from the center, more than a burster range of 90m with 80m of resonators, so at least L6
      guess.extractChatData({
        result: [
          message(5, 'SYSTEM_BROADCAST', [player('bob'), text(' destroyed an '), text('L8'), text(' Resonator on '), portal(50000000, 10000000)]),
          message(5, 'SYSTEM_NARROWCAST', [
            text('Your '),
            text('L3'),
            text(' Resonator on '),
            portal(50002000, 10004000),
            text(' was destroyed by '),
            player('bob'),
          ]),
          message(5, 'SYSTEM_NARROWCAST', [text('Your Portal '), portal(50000000, 10000000), text(' is under attack by '), player('bob')]),
          // an attack at another time does not count
          message(6, 'SYSTEM_NARROWCAST', [text('Your Portal '), portal(51000000, 10000000), text(' neutralized by '), player('bob')]),
        ],
      });
      expect(guess.fetchLevelDetailsByPlayer('bob')).to.deep.equal({ min: 6, guessed: 6 });
    });

    it('skips players known at level 8, and attacks on one portal', () => {
      guess.savePlayerLevel('carol', 8, false);
      const handle = sinon.spy(guess, 'handleAttackData');
      guess.extractChatData({
        result: [
          message(5, 'SYSTEM_NARROWCAST', [text('Your Portal '), portal(50000000, 10000000), text(' neutralized by '), player('carol')]),
          message(5, 'SYSTEM_NARROWCAST', [text('Your Portal '), portal(50010000, 10000000), text(' neutralized by '), player('carol')]),
          message(5, 'SYSTEM_NARROWCAST', [text('Your Portal '), portal(50000000, 10000000), text(' neutralized by '), player('dave')]),
          message(5, 'SYSTEM_NARROWCAST', [text('Your Portal '), portal(50000000, 10000000), text(' is under attack by '), player('dave')]),
        ],
      });
      expect(handle.called).to.be.false;
    });
  });

  describe('enclosing circle', () => {
    it('finds the smallest circle around points', () => {
      const points = [
        { x: 0, y: 0 },
        { x: 4, y: 0 },
        { x: 2, y: 1 },
        { x: 2, y: -2 },
      ];
      const circle = guess.calculateCircleWithAnchor(points, points[3]);
      expect(circle.x).to.be.closeTo(2, 1e-9);
      expect(circle.y).to.be.closeTo(0, 1e-9);
      expect(circle.radius).to.be.closeTo(2, 1e-9);
      points.forEach((p) => expect(guess.isPointInCircle(p, circle)).to.be.true);
    });

    it('makes a circle of two points, and measures distances', () => {
      expect(guess.calculateCircleFromBisector({ x: 0, y: 0 }, { x: 6, y: 8 })).to.deep.equal({ x: 3, y: 4, radius: 5 });
      expect(guess.getDistance({ x: 1, y: 1 }, { x: 4, y: 5 })).to.equal(5);
      expect(guess.isPointInCircle({ x: 5, y: 0 }, { x: 0, y: 0, radius: 5 })).to.be.true;
      expect(guess.isPointInCircle({ x: 5.1, y: 0 }, { x: 0, y: 0, radius: 5 })).to.be.false;
    });

    it('ignores attack data that makes no sense', () => {
      const warn = sinon.stub(console, 'warn');
      guess.handleAttackData('erin', [
        { x: 10, y: 50 },
        { x: 10, y: 51 },
      ]);
      expect(warn.calledOnce).to.be.true;
      expect(guess._nameToLevelCache).to.deep.equal({});
    });
  });

  it('sorts players by level, then by name', () => {
    expect(guess.sort({ b: 3, A: 3, c: 8, d: 1 })).to.deep.equal(['c', 'A', 'b', 'd']);
  });

  describe('guess', () => {
    let savedPortal;
    let savedIsSystemPlayer;
    let savedGetTeam;
    let dialog;

    beforeEach(() => {
      savedPortal = IITC.portal;
      const all = {
        // portal details as decoded: the owner of a captured portal, none for a neutral one
        p1: { owner: 'alice', team: 'E', resonators: [reso('bob', 6), reso('__MACHINA__', 1), null], mods: [] },
        p2: { owner: 'carol', team: 'R', resonators: [reso('carol', 5)], mods: [] },
        p4: { owner: '', team: 'N', resonators: [], mods: [] },
      };
      IITC.portal = { details: { get: (guid) => all[guid] } };
      savedIsSystemPlayer = IITC.utils.isSystemPlayer;
      IITC.utils.isSystemPlayer = (nick) => nick === '__MACHINA__';
      savedGetTeam = window.getTeam;
      window.getTeam = (details) => (details.team === 'E' ? window.TEAM_ENL : window.TEAM_RES);
      window.portals = { p1: {}, p2: {}, p3: {}, p4: {} };
      dialog = sinon.stub(window, 'dialog');
      guess.savePlayerLevel('alice', 7, true);
      guess.savePlayerLevel('bob', 6, true);
      guess.savePlayerLevel('carol', 5, true);
    });

    afterEach(() => {
      IITC.portal = savedPortal;
      IITC.utils.isSystemPlayer = savedIsSystemPlayer;
      window.getTeam = savedGetTeam;
      delete window.portals;
    });

    it('lists the players of the portals seen with their least level, by faction', () => {
      guess.guess();

      const options = dialog.firstCall.args[0];
      expect(options.title).to.equal('Player levels: R5.00, E6.50');
      expect(options.id).to.equal('guess-player-levels');
      expect(options.text).to.equal(
        'Players have at least the following level:\n\n' +
          'Resistance:\t   \tEnlightened:\t\n' +
          '\n<mark class="nickname res">carol</mark>\t5\t<mark class="nickname enl">alice</mark>\t7\n' +
          '\n\t\t<mark class="nickname enl">bob</mark>\t6\n' +
          '\nTotal level :\t5\tTotal level :\t13' +
          '\nTotal player:\t1\tTotal player:\t2' +
          '\nAverage level:\t5.00\tAverage level:\t6.50' +
          '\n\nOnly players from recently viewed portal details are listed.'
      );
    });

    it('resets the guesses from the portals seen', () => {
      guess.savePlayerLevel('alice', 8, false);
      guess.guess();
      clock.tick(500);
      dialog.firstCall.args[0].buttons['RESET GUESSES']();

      expect(localStorage.getItem(KEY)).to.be.null;
      expect(guess._nameToLevelCache).to.deep.equal({
        '#bob': { min: 6, guessed: 6 },
        '#carol': { min: 1, guessed: 5 },
      });
      clock.tick(1);
      expect(dialog.calledTwice).to.be.true;
    });
  });
});
