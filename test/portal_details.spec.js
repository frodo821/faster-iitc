import { describe, it, before, beforeEach, afterEach } from 'mocha';
import { expect } from 'chai';
import sinon from 'sinon';

/* global IITC */
/* eslint-disable no-unused-expressions */

// Records the most recently constructed cache so tests can inspect it
let lastCache;

class MockDataCache {
  constructor() {
    lastCache = this;
    this.data = {};
    this.expireInterval = null;
  }
  startExpireInterval(seconds) {
    this.expireInterval = seconds;
  }
  get(guid) {
    return this.data[guid];
  }
  store(guid, dict) {
    this.data[guid] = dict;
    return true;
  }
  isFresh(guid) {
    return Object.hasOwn(this.data, guid);
  }
  remove(guid) {
    delete this.data[guid];
    return true;
  }
  keys() {
    return Object.keys(this.data);
  }
}

// option values and COMM hooks the module reads at setup
const optionValues = { 'iitc.portalDetailsFreshAge': 15, 'iitc.portalDetailsCommWatch': true };
let hooks;
let backgroundChannels;

// portal_details builds its cache from IITC.map.Cache, so scope the mock to these suites and restore it afterwards
// other suites share these globals, so each test swaps in stubs and puts the originals back
let originalCache;
let originalGlobals;
function setupWithMockCache() {
  hooks = {};
  backgroundChannels = {};
  originalGlobals = {
    options: IITC.options,
    chat: IITC.chat,
    addHook: window.addHook,
    removeHook: window.removeHook,
    portals: window.portals,
    selectedPortal: window.selectedPortal,
  };
  IITC.options = { get: (key) => optionValues[key] };
  IITC.chat = { backgroundChannelData: (instance, channel, flag) => (backgroundChannels[`${instance}:${channel}`] = flag) };
  window.addHook = (event, callback) => (hooks[event] = callback);
  window.removeHook = (event) => delete hooks[event];
  window.portals = {};
  window.selectedPortal = null;

  originalCache = IITC.map.Cache;
  IITC.map.Cache = MockDataCache;
  IITC.portal.details.setup();
}
function restoreCache() {
  IITC.map.Cache = originalCache;
  IITC.options = originalGlobals.options;
  IITC.chat = originalGlobals.chat;
  window.addHook = originalGlobals.addHook;
  window.removeHook = originalGlobals.removeHook;
  window.portals = originalGlobals.portals;
  window.selectedPortal = originalGlobals.selectedPortal;
}

before(async () => {
  // IITC.portal must exist for the module to attach .details and register aliases
  await import('../core/code/portal.js');
  // map.js declares IITC.map; map_cache.js provides the real IITC.map.Cache the mock stands in for
  await import('../core/code/map.js');
  await import('../core/code/map_cache.js');

  globalThis.window.decodeArray = { portal: () => ({ mods: [1] }) };
  IITC.map.request = { renderer: { createPortalEntity: () => ({ options: { data: { guid: 'OK', image: null } } }) } };
  globalThis.Image = class {};

  await import('../core/code/portal_details.js');
});

describe('IITC.portal.details namespace', () => {
  it('keeps the legacy window.portalDetail namespace as an alias', () => {
    expect(window.portalDetail).to.equal(IITC.portal.details);
    expect(window.portalDetail.request).to.equal(IITC.portal.details.request);
  });
});

describe('IITC.portal.details cache', () => {
  beforeEach(setupWithMockCache);
  afterEach(restoreCache);

  it('setup initializes an expiring cache', () => {
    IITC.portal.details.setup();
    expect(lastCache).to.be.instanceOf(MockDataCache);
    expect(lastCache.expireInterval).to.equal(20);
  });

  it('store/get/isFresh/remove delegate to the cache', () => {
    IITC.portal.details.setup();
    expect(IITC.portal.details.isFresh('g')).to.be.false;

    IITC.portal.details.store('g', { value: 1 });
    expect(IITC.portal.details.get('g')).to.deep.equal({ value: 1 });
    expect(IITC.portal.details.isFresh('g')).to.be.true;

    IITC.portal.details.remove('g');
    expect(IITC.portal.details.isFresh('g')).to.be.false;
  });
});

describe('IITC.portal.details.request', () => {
  beforeEach(setupWithMockCache);
  afterEach(restoreCache);

  it('de-duplicates concurrent requests for the same portal', () => {
    window.postAjax = sinon.stub(); // never invokes callbacks -> request stays pending

    const first = IITC.portal.details.request('DUP');
    const second = IITC.portal.details.request('DUP');

    expect(window.postAjax.calledOnce).to.be.true;
    expect(first).to.equal(second);
  });

  it('stores details and fires portalDetailLoaded on success', () => {
    IITC.portal.details.setup();
    window.runHooks = sinon.spy();
    window.postAjax = (action, params, success) => success({ result: new Array(14).fill(0) });

    IITC.portal.details.request('OK');

    expect(IITC.portal.details.get('OK')).to.deep.equal({ mods: [1] });
    expect(window.runHooks.calledWith('portalDetailLoaded', sinon.match({ success: true }))).to.be.true;
  });

  it('fires portalDetailLoaded with success=false on failure', () => {
    window.runHooks = sinon.spy();
    window.postAjax = (action, params, success, error) => error();

    IITC.portal.details.request('FAIL');

    expect(window.runHooks.calledWith('portalDetailLoaded', sinon.match({ success: false }))).to.be.true;
  });

  it('resolves a native promise and keeps jQuery-style .done() for compatibility', async () => {
    IITC.portal.details.setup();
    window.runHooks = sinon.spy();
    window.postAjax = (action, params, success) => success({ result: new Array(14).fill(0) });

    const promise = IITC.portal.details.request('DONE');

    const doneData = await new Promise((resolve) => {
      const returned = promise.done((data) => resolve(data));
      expect(returned).to.equal(promise); // .done returns the same promise for chaining
    });
    expect(doneData).to.deep.equal({ guid: 'OK', image: null });

    // the same value is available via a native await
    expect(await promise).to.deep.equal({ guid: 'OK', image: null });
  });

  it('rejects and keeps jQuery-style .fail() for compatibility', async () => {
    IITC.portal.details.setup();
    window.runHooks = sinon.spy();
    window.postAjax = (action, params, success, error) => error();

    const promise = IITC.portal.details.request('FAILP');

    const failed = await new Promise((resolve) => {
      promise.fail(() => resolve(true));
    });
    expect(failed).to.be.true;
  });

  it('clears the queue after settling so a later call re-fetches', async () => {
    IITC.portal.details.setup();
    window.runHooks = sinon.spy();
    const postAjax = sinon.stub().callsFake((action, params, success) => success({ result: new Array(14).fill(0) }));
    window.postAjax = postAjax;

    await IITC.portal.details.request('REFETCH');
    await IITC.portal.details.request('REFETCH');

    expect(postAjax.calledTwice).to.be.true;
  });
});

describe('IITC.portal.details cache policy', () => {
  beforeEach(setupWithMockCache);
  afterEach(restoreCache);

  // a game message naming a portal at a position, sent at a time
  const commMessage = (time, latE6, lngE6, plextType = 'SYSTEM_BROADCAST') => [
    `msg-${time}`,
    time,
    {
      plext: {
        plextType,
        markup: [
          ['PLAYER', { plain: 'agent', team: 'RESISTANCE' }],
          ['TEXT', { plain: ' destroyed a Resonator on ' }],
          ['PORTAL', { name: 'P', latE6, lngE6 }],
        ],
      },
    },
  ];

  beforeEach(() => {
    window.portals = { P: { options: { data: { latE6: 1000, lngE6: 2000 } } } };
    window.postAjax = sinon.stub();
  });

  it('keeps details fresh for the age set in the options', () => {
    expect(lastCache.REQUEST_CACHE_FRESH_AGE).to.equal(15 * 60);
    expect(lastCache.REQUEST_CACHE_MAX_AGE).to.be.greaterThan(15 * 60);

    IITC.portal.details._applyFreshAge(5);
    expect(lastCache.REQUEST_CACHE_FRESH_AGE).to.equal(5 * 60);
  });

  it('watches the all-channel COMM in the background, as the option says', () => {
    expect(backgroundChannels['core.portalDetails:all']).to.be.true;
    expect(hooks.commDataAvailable).to.be.a('function');

    IITC.portal.details._applyCommWatch(false);
    expect(backgroundChannels['core.portalDetails:all']).to.be.false;
  });

  it('drops details that a newer game message in COMM reports a change for', () => {
    IITC.portal.details.store('P', { timestamp: 100 });

    hooks.commDataAvailable({ channel: 'all', result: [commMessage(200, 1000, 2000)] });

    expect(IITC.portal.details.get('P')).to.be.undefined;
  });

  it('keeps details when COMM is older than them, is chat, or names another portal', () => {
    IITC.portal.details.store('P', { timestamp: 100 });

    hooks.commDataAvailable({
      channel: 'all',
      result: [commMessage(50, 1000, 2000), commMessage(200, 1000, 2000, 'PLAYER_GENERATED'), commMessage(200, 1, 2)],
    });

    expect(IITC.portal.details.get('P')).to.deep.equal({ timestamp: 100 });
  });

  it('reloads the selected portal once COMM drops its details', () => {
    window.selectedPortal = 'P';
    IITC.portal.details.store('P', { timestamp: 100 });

    hooks.commDataAvailable({ channel: 'all', result: [commMessage(200, 1000, 2000)] });

    expect(window.postAjax.calledOnceWith('getPortalDetails', { guid: 'P' })).to.be.true;
  });

  it('dropIfOlder keeps fresh details that are current and hands them back', () => {
    IITC.portal.details.store('P', { timestamp: 100 });
    expect(IITC.portal.details.dropIfOlder('P', 100)).to.deep.equal({ timestamp: 100 });
    expect(IITC.portal.details.get('P')).to.deep.equal({ timestamp: 100 });
  });

  it('dropIfOlder drops fresh details older than the timestamp', () => {
    IITC.portal.details.store('P', { timestamp: 100 });
    expect(IITC.portal.details.dropIfOlder('P', 200)).to.be.undefined;
    expect(IITC.portal.details.get('P')).to.be.undefined;
  });

  it('dropIfOlder leaves a portal without fresh details alone', () => {
    expect(IITC.portal.details.dropIfOlder('P', 200)).to.be.undefined;
  });

  it('does not reload a portal that is not selected', () => {
    IITC.portal.details.store('P', { timestamp: 100 });

    IITC.portal.details.invalidate('P');

    expect(IITC.portal.details.get('P')).to.be.undefined;
    expect(window.postAjax.called).to.be.false;
  });

  it('clear empties the cache and reloads the selected portal', () => {
    window.portals.Q = { options: { data: { latE6: 1, lngE6: 2 } } };
    window.selectedPortal = 'Q';
    IITC.portal.details.store('P', { timestamp: 100 });
    IITC.portal.details.store('Q', { timestamp: 100 });

    IITC.portal.details.clear();

    expect(lastCache.keys()).to.be.empty;
    expect(window.postAjax.calledOnceWith('getPortalDetails', { guid: 'Q' })).to.be.true;
  });
});
