import { describe, it, before, after, beforeEach, afterEach } from 'mocha';
import { expect } from 'chai';
import sinon from 'sinon';

/* global IITC, L */
/* eslint-disable no-unused-expressions */

/**
 * Boundary of the deprecated globals (core/code/_deprecated.js): old functions and settings plugins still use,
 * kept as they were: their kind of function, arity, results, and what they ask of the core in turn.
 * Baseline: upstream (see ./deviations.js).
 */

const NAMES = [
  'portalApGainMaths',
  'getPortalApGain',
  'potentialPortalLevel',
  'findPortalLatLng',
  'androidCopy',
  'getTeam',
  'renderUpdateStatus',
  'smartphoneInfo',
  'pushPortalGuidPositionCache',
  'setupStyles',
  'saveFile',
  'aboutIITC',
];

// as loaded: other specs may replace some of them
const loaded = {};
let loadedUrlPortal;
let loadedUrlPortalLL;

before(async () => {
  await import('../../core/code/_deprecated.js');
  for (const name of NAMES) loaded[name] = window[name];
  loadedUrlPortal = window.urlPortal;
  loadedUrlPortalLL = window.urlPortalLL;
});

describe('boundary: deprecated globals', () => {
  let saved;

  beforeEach(() => {
    saved = {
      window: Object.fromEntries(['portals', 'links', 'fields', 'MAX_PORTAL_LEVEL', 'PLAYER', ...NAMES].map((name) => [name, window[name]])),
      IITC: { portal: IITC.portal, statusbar: IITC.statusbar, utils: IITC.utils, options: IITC.options },
    };
    Object.assign(window, loaded);
    window.MAX_PORTAL_LEVEL = 8;
  });

  afterEach(() => {
    sinon.restore();
    for (const [key, value] of Object.entries(saved.window)) {
      if (value === undefined) delete window[key];
      else window[key] = value;
    }
    Object.assign(IITC, saved.IITC);
  });

  it('are functions of their kind and arity', () => {
    const arity = {
      portalApGainMaths: 3,
      getPortalApGain: 1,
      potentialPortalLevel: 1,
      findPortalLatLng: 1,
      androidCopy: 0,
      getTeam: 1,
      renderUpdateStatus: 0,
      smartphoneInfo: 1,
      pushPortalGuidPositionCache: 0,
      setupStyles: 0,
      saveFile: 3,
      aboutIITC: 0,
    };
    const arrows = ['saveFile', 'aboutIITC'];
    for (const [name, length] of Object.entries(arity)) {
      const fn = loaded[name];
      expect(fn, name).to.be.a('function');
      expect(fn.length, name).to.equal(length);
      if (arrows.includes(name)) expect(fn.prototype, name).to.be.undefined;
      else expect(fn.prototype, name).to.be.an('object');
    }
  });

  it('urlPortal and urlPortalLL start as null', () => {
    expect(loadedUrlPortal).to.be.null;
    expect(loadedUrlPortalLL).to.be.null;
  });

  describe('portalApGainMaths', () => {
    it('gives the AP of capturing an empty portal, and of destroying a full one', () => {
      expect(window.portalApGainMaths(0, 0, 0)).to.deep.equal({
        friendlyAp: 8 * 125 + 500 + 250,
        enemyAp: 500 + 8 * 125 + 250,
        destroyAp: 0,
        destroyResoAp: 0,
        captureAp: 500 + 8 * 125 + 250,
      });
      expect(window.portalApGainMaths(8, 3, 2)).to.deep.equal({
        friendlyAp: 0,
        enemyAp: 8 * 75 + 3 * 187 + 2 * 750 + 1750,
        destroyAp: 8 * 75 + 3 * 187 + 2 * 750,
        destroyResoAp: 8 * 75,
        captureAp: 1750,
      });
      expect(window.portalApGainMaths(5, 1, 0).friendlyAp).to.equal(3 * 125 + 250);
    });

    it('reads the AP constants from window', () => {
      sinon.stub(window, 'DEPLOY_RESONATOR').value(1);
      sinon.stub(window, 'DESTROY_LINK').value(2);
      expect(window.portalApGainMaths(6, 1, 0)).to.deep.include({ friendlyAp: 2 + 250, destroyAp: 6 * 75 + 2 });
    });
  });

  describe('getPortalApGain', () => {
    it('asks IITC.portal for the counts, and window.portalApGainMaths for the AP', () => {
      window.portals = { g: { options: { data: { resCount: 4 } } } };
      IITC.portal = { getLinksCount: sinon.stub().returns(2), getFieldsCount: sinon.stub().returns(1) };
      const result = { ap: 1 };
      window.portalApGainMaths = sinon.stub().returns(result);
      expect(window.getPortalApGain('g')).to.equal(result);
      expect(IITC.portal.getLinksCount.calledOnceWithExactly('g')).to.be.true;
      expect(IITC.portal.getFieldsCount.calledOnceWithExactly('g')).to.be.true;
      expect(window.portalApGainMaths.calledOnceWithExactly(4, 2, 1)).to.be.true;
    });

    it('is undefined for a portal not loaded', () => {
      window.portals = {};
      expect(window.getPortalApGain('g')).to.be.undefined;
    });
  });

  describe('potentialPortalLevel', () => {
    const reso = (level, owner = 'other') => ({ level, owner });

    beforeEach(() => {
      IITC.portal = { getLevel: sinon.stub().returns(1) };
      window.PLAYER = { level: 8, nickname: 'me', team: 'ENLIGHTENED' };
    });

    it('is the level as IITC.portal.getLevel has it, for a portal of the other team', () => {
      const d = { team: 'RESISTANCE', resonators: [] };
      IITC.portal.getLevel.returns(3);
      expect(window.potentialPortalLevel(d)).to.equal(3);
      expect(IITC.portal.getLevel.calledOnceWithExactly(d)).to.be.true;
    });

    it('fills the portal up with the resonators the agent may still deploy', () => {
      const d = { team: 'ENLIGHTENED', resonators: Array.from({ length: 8 }, () => reso(1)) };
      expect(window.potentialPortalLevel(d)).to.equal((8 + 7 + 6 + 6 + 5 + 5 + 4 + 4) / 8);
    });

    it('counts the resonators of the agent, and empty slots', () => {
      const d = { team: 'ENLIGHTENED', resonators: [reso(8, 'me'), reso(7, 'me'), null, null, reso(2), reso(2), reso(1), reso(1)] };
      expect(window.potentialPortalLevel(d)).to.equal((8 + 7 + 6 + 6 + 5 + 5 + 4 + 4) / 8);
    });

    it('depends on the level of the agent', () => {
      window.PLAYER = { level: 5, nickname: 'me', team: 'ENLIGHTENED' };
      const d = { team: 'ENLIGHTENED', resonators: Array.from({ length: 8 }, () => reso(1)) };
      expect(window.potentialPortalLevel(d)).to.equal((5 + 5 + 4 + 4 + 4 + 4 + 3 + 3) / 8);
    });
  });

  describe('findPortalLatLng', () => {
    beforeEach(() => {
      window.portals = {};
      window.fields = {};
      window.links = {};
      IITC.portal = { details: { get: sinon.stub().returns(undefined) } };
    });

    it('takes the position of a loaded portal', () => {
      const latLng = { lat: 1, lng: 2 };
      window.portals = { g: { getLatLng: () => latLng } };
      expect(window.findPortalLatLng('g')).to.equal(latLng);
      expect(IITC.portal.details.get.called).to.be.false;
    });

    it('then of the cached details', () => {
      IITC.portal.details.get.withArgs('g').returns({ latE6: 1500000, lngE6: -2500000 });
      const latLng = window.findPortalLatLng('g');
      expect(latLng).to.be.an.instanceOf(L.LatLng);
      expect([latLng.lat, latLng.lng]).to.deep.equal([1.5, -2.5]);
    });

    it('then of the points of fields', () => {
      window.fields = {
        f: {
          options: {
            data: {
              points: [
                { guid: 'a', latE6: 1, lngE6: 2 },
                { guid: 'g', latE6: 3000000, lngE6: 4000000 },
              ],
            },
          },
        },
      };
      window.links = { l: { options: { data: { oGuid: 'g', oLatE6: 9, oLngE6: 9 } } } };
      const latLng = window.findPortalLatLng('g');
      expect(latLng).to.be.an.instanceOf(L.LatLng);
      expect([latLng.lat, latLng.lng]).to.deep.equal([3, 4]);
    });

    it('then of the ends of links', () => {
      window.links = {
        l1: { options: { data: { oGuid: 'a', dGuid: 'g', oLatE6: 0, oLngE6: 0, dLatE6: 5000000, dLngE6: 6000000 } } },
        l2: { options: { data: { oGuid: 'g', dGuid: 'b', oLatE6: 7000000, oLngE6: 8000000, dLatE6: 0, dLngE6: 0 } } },
      };
      const latLng = window.findPortalLatLng('g');
      expect([latLng.lat, latLng.lng]).to.deep.equal([5, 6]);
      expect(window.findPortalLatLng('b')).to.deep.include({ lat: 0, lng: 0 });
    });

    it('is undefined when nothing knows the portal', () => {
      expect(window.findPortalLatLng('g')).to.be.undefined;
    });
  });

  it('androidCopy lets the other actions run', () => {
    expect(window.androidCopy('text')).to.be.true;
  });

  it('getTeam gives the team id of the details, from IITC.utils.getTeamId', () => {
    IITC.utils = { getTeamId: sinon.stub().returns(2) };
    expect(window.getTeam({ team: 'E' })).to.equal(2);
    expect(IITC.utils.getTeamId.calledOnceWithExactly('E')).to.be.true;
  });

  it('renderUpdateStatus and smartphoneInfo update the status bar', () => {
    IITC.statusbar = { map: { update: sinon.stub().returns('map') }, portal: { update: sinon.stub().returns('portal') } };
    expect(window.renderUpdateStatus('ignored')).to.equal('map');
    expect(IITC.statusbar.map.update.calledOnceWithExactly()).to.be.true;
    const data = { selectedPortalGuid: 'g' };
    expect(window.smartphoneInfo(data, 'ignored')).to.equal('portal');
    expect(IITC.statusbar.portal.update.calledOnceWithExactly(data)).to.be.true;
  });

  it('pushPortalGuidPositionCache does nothing', () => {
    expect(window.pushPortalGuidPositionCache('g', 1, 2)).to.be.undefined;
  });

  it('saveFile hands its arguments to IITC.utils.exportFile', () => {
    IITC.utils = { exportFile: sinon.stub().returns('done') };
    expect(window.saveFile('data', 'a.txt', 'text/plain', 'extra')).to.equal('done');
    expect(IITC.utils.exportFile.calledOnceWithExactly('data', 'a.txt', 'text/plain')).to.be.true;
  });

  it('aboutIITC opens the about page of the options', () => {
    IITC.options = { open: sinon.stub().returns('opened') };
    expect(window.aboutIITC('ignored')).to.equal('opened');
    expect(IITC.options.open.calledOnceWithExactly('about')).to.be.true;
  });

  describe('setupStyles', () => {
    let styles;
    beforeEach(() => {
      styles = document.head.querySelectorAll('style').length;
    });
    afterEach(() => {
      document.head.querySelectorAll('style[data-test]').forEach((style) => style.remove());
    });

    it('adds no style of its own', () => {
      expect(window.setupStyles()).to.be.undefined;
      expect(document.head.querySelectorAll('style').length).to.equal(styles);
    });

    it('adds the rules a plugin injects into its array, as a style in the head', () => {
      const source = window.setupStyles.toString();
      expect(source).to.include('[].join(');
      const patched = source.replace('[].join(', "['#test { color: red; }'].join(");
      // as plugins do: rewrite the source, and evaluate it in the page
      const setupStyles = new Function('return ' + patched)();
      setupStyles();
      const added = document.head.querySelectorAll('style');
      expect(added.length).to.equal(styles + 1);
      const style = added[added.length - 1];
      style.setAttribute('data-test', '');
      expect(style.textContent).to.equal('#test { color: red; }');
    });
  });

  describe('CSS settings', () => {
    const settings = {
      HIDDEN_SCROLLBAR_ASSUMED_WIDTH: '--hidden-scrollbar-width',
      SIDEBAR_WIDTH: '--sidebar-width',
      CHAT_SHRINKED: '--chat-shrinked',
    };
    const root = document.documentElement;

    before(() => {
      globalThis.getComputedStyle = (element) => document.defaultView.getComputedStyle(element);
    });
    after(() => {
      delete globalThis.getComputedStyle;
    });
    afterEach(() => {
      for (const variable of Object.values(settings)) root.style.removeProperty(variable);
    });

    for (const [name, variable] of Object.entries(settings)) {
      it(`${name} is an accessor of the CSS variable ${variable}`, () => {
        const descriptor = Object.getOwnPropertyDescriptor(window, name);
        expect(descriptor.configurable).to.be.true;
        expect(descriptor.enumerable).to.be.false;
        expect(descriptor.get.length).to.equal(0);
        expect(descriptor.set.length).to.equal(1);
        expect(descriptor.get.prototype).to.be.an('object');

        expect(window[name]).to.be.NaN;
        window[name] = 42;
        expect(root.style.getPropertyValue(variable)).to.equal('42px');
        expect(window[name]).to.equal(42);
        root.style.setProperty(variable, '12.7px');
        expect(window[name]).to.equal(12);
      });
    }
  });
});
