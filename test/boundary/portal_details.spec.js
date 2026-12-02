import { describe, it, before, beforeEach, afterEach } from 'mocha';
import { expect } from 'chai';
import sinon from 'sinon';
import { expected } from './deviations.js';

/* global IITC, L */
/* eslint-disable no-unused-expressions */

/**
 * Boundary of the portal details cache, as plugins see it: the IITC.portal.details API, the
 * portalDetailLoaded hook, and how the cache follows map data, markers and the selected portal.
 * Baseline: upstream (see ./deviations.js).
 */

before(async () => {
  await import('../../core/code/utils.js');
  await import('../../core/code/map.js');
  await import('../../core/code/map_cache.js');
  await import('../../core/code/map_renderer.js');
  await import('../../core/code/portal.js');
  await import('../../core/code/portal_marker.js');
  await import('../../core/code/options.js');
  await import('../../core/code/options_general.js');
  await import('../../core/code/portal_details.js');
  await import('../../core/code/_deprecated.js');
  await import('../../core/code/popover.js');
  await import('../../core/code/sidebar.js');
});

// each test uses its own portal: a request that is never answered stays pending in the module for good
let GUID;
let guidCount = 0;
const nextGuid = () => (GUID = `portal-${++guidCount}`);
const EXPIRE_RUN = 20; // seconds between the cache expiry runs

// a hook registry standing in for hooks.js, recording every hook fired
let hooks;
let fired;
const firedHooks = (event) => fired.filter(([name]) => name === event).map(([, data]) => data);

// globals the specs swap and put back, as other suites share them
let saved;
let clock;

const swapGlobals = () => {
  saved = {
    addHook: window.addHook,
    removeHook: window.removeHook,
    runHooks: window.runHooks,
    postAjax: window.postAjax,
    portals: window.portals,
    selectedPortal: window.selectedPortal,
    decodeArray: window.decodeArray,
    ornaments: window.ornaments,
    request: IITC.map.request,
    chat: IITC.chat,
    Image: globalThis.Image,
  };

  nextGuid();
  hooks = {};
  fired = [];
  window.addHook = (event, callback) => (hooks[event] ||= []).push(callback);
  window.removeHook = (event, callback) => {
    hooks[event] = (hooks[event] || []).filter((cb) => cb !== callback);
  };
  window.runHooks = (event, data) => {
    fired.push([event, data]);
    (hooks[event] || []).forEach((cb) => cb(data));
    return true;
  };
  window.postAjax = sinon.stub();
  window.portals = {};
  window.selectedPortal = null;
  window.ornaments = { addPortal: () => {} };
  IITC.chat = { ...saved.chat, backgroundChannelData: () => {} };
};

const restoreGlobals = () => {
  window.addHook = saved.addHook;
  window.removeHook = saved.removeHook;
  window.runHooks = saved.runHooks;
  window.postAjax = saved.postAjax;
  window.portals = saved.portals;
  window.selectedPortal = saved.selectedPortal;
  window.decodeArray = saved.decodeArray;
  window.ornaments = saved.ornaments;
  IITC.map.request = saved.request;
  IITC.chat = saved.chat;
  globalThis.Image = saved.Image;
};

// getPortalDetails answers: the decoded details and the marker the renderer builds from them
let DECODED;
const RESULT = ['p', 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 100];
let renderedPortal;

const answerDetails = () => {
  DECODED = { guid: GUID, timestamp: 100, level: 8, team: 'E', mods: [], resonators: [], image: 'portal.png' };
  window.decodeArray = { portal: sinon.stub().callsFake(() => structuredClone(DECODED)) };
  renderedPortal = { options: { data: { ...DECODED } } };
  IITC.map.request = { renderer: { createPortalEntity: sinon.stub().returns(renderedPortal) } };
};

const succeed = (result = RESULT) => window.postAjax.callsFake((action, params, success) => success({ result }));

describe('boundary: IITC.portal.details', () => {
  beforeEach(() => {
    swapGlobals();
    clock = sinon.useFakeTimers({ now: 1e12, toFake: ['Date', 'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout'] });
    IITC.portal.details.setup();
    answerDetails();
  });

  afterEach(() => {
    clock.restore();
    restoreGlobals();
    sinon.restore();
  });

  describe('API surface', () => {
    it('offers get, store, isFresh, remove and request, also as window.portalDetail', () => {
      for (const name of ['get', 'store', 'isFresh', 'remove', 'request']) {
        expect(IITC.portal.details[name], name).to.be.a('function');
      }
      expect(window.portalDetail).to.equal(IITC.portal.details);
    });
  });

  describe('cache', () => {
    it('knows nothing of a portal never stored', () => {
      expect(IITC.portal.details.get(GUID)).to.be.undefined;
      expect(IITC.portal.details.isFresh(GUID)).to.be.undefined;
    });

    it('hands out copies, so changing what get returned leaves the cache alone', () => {
      const details = { guid: GUID, nested: { a: 1 } };
      IITC.portal.details.store(GUID, details);
      details.nested.a = 2;
      IITC.portal.details.get(GUID).nested.a = 3;
      expect(IITC.portal.details.get(GUID)).to.deep.equal({ guid: GUID, nested: { a: 1 } });
    });

    it('counts stored details fresh for the fresh age, then stale', () => {
      const freshAge = expected('detailsFreshAge');
      IITC.portal.details.store(GUID, { guid: GUID });
      expect(IITC.portal.details.isFresh(GUID)).to.be.true;

      clock.tick(freshAge * 1000);
      expect(IITC.portal.details.isFresh(GUID)).to.be.true;

      clock.tick(1);
      expect(IITC.portal.details.isFresh(GUID)).to.be.false;
      expect(IITC.portal.details.get(GUID)).to.deep.equal({ guid: GUID });
    });

    it('drops stale details on the first expiry run past the maximum age', () => {
      const maxAge = expected('detailsMaxAge');
      IITC.portal.details.store(GUID, { guid: GUID });

      // the last expiry run that still finds the entry within its maximum age
      clock.tick(Math.floor(maxAge / EXPIRE_RUN) * EXPIRE_RUN * 1000);
      expect(IITC.portal.details.get(GUID)).to.deep.equal({ guid: GUID });

      clock.tick(EXPIRE_RUN * 1000);
      expect(IITC.portal.details.get(GUID)).to.be.undefined;
      expect(IITC.portal.details.isFresh(GUID)).to.be.undefined;
    });

    it('storing again starts the fresh age over', () => {
      IITC.portal.details.store(GUID, { v: 1 });
      clock.tick(expected('detailsFreshAge') * 1000);
      IITC.portal.details.store(GUID, { v: 2 });
      clock.tick(expected('detailsFreshAge') * 1000);
      expect(IITC.portal.details.isFresh(GUID)).to.be.true;
      expect(IITC.portal.details.get(GUID)).to.deep.equal({ v: 2 });
    });

    it('remove forgets the portal', () => {
      IITC.portal.details.store(GUID, { guid: GUID });
      IITC.portal.details.remove(GUID);
      expect(IITC.portal.details.get(GUID)).to.be.undefined;
      expect(IITC.portal.details.isFresh(GUID)).to.be.undefined;
    });
  });

  describe('request', () => {
    it('posts getPortalDetails for the portal', () => {
      IITC.portal.details.request(GUID);
      expect(window.postAjax.calledOnce).to.be.true;
      expect(window.postAjax.firstCall.args.slice(0, 2)).to.deep.equal(['getPortalDetails', { guid: GUID }]);
    });

    it('on success caches the decoded details, then fires portalDetailLoaded with the rendered portal', () => {
      succeed();
      let seenInHook;
      window.addHook('portalDetailLoaded', () => {
        seenInHook = { details: IITC.portal.details.get(GUID), fresh: IITC.portal.details.isFresh(GUID) };
      });

      IITC.portal.details.request(GUID);

      expect(window.decodeArray.portal.calledOnceWithExactly(RESULT, 'detailed')).to.be.true;
      expect(IITC.map.request.renderer.createPortalEntity.calledOnceWithExactly([GUID, RESULT[13], RESULT], 'detailed')).to.be.true;
      const loaded = firedHooks('portalDetailLoaded');
      expect(loaded).to.have.length(1);
      expect(loaded[0]).to.have.all.keys('guid', 'success', 'details', 'ent', 'portal');
      expect(loaded[0]).to.include({ guid: GUID, success: true, portal: renderedPortal, details: renderedPortal.options.data });
      expect(loaded[0].ent).to.deep.equal([GUID, RESULT[13], RESULT]);
      expect(seenInHook).to.deep.equal({ details: DECODED, fresh: true });
    });

    it('resolves with the rendered portal data, after the hook has run', async () => {
      succeed();
      const order = [];
      window.addHook('portalDetailLoaded', () => order.push('hook'));

      const data = await IITC.portal.details.request(GUID).then((value) => {
        order.push('then');
        return value;
      });

      expect(data).to.equal(renderedPortal.options.data);
      expect(order).to.deep.equal(['hook', 'then']);
    });

    it('on a failed request fires portalDetailLoaded with only guid and success=false, and rejects', async () => {
      window.postAjax.callsFake((action, params, success, error) => error());

      const failed = sinon.spy();
      await IITC.portal.details
        .request(GUID)
        .fail(failed)
        .catch(() => {});

      expect(firedHooks('portalDetailLoaded')).to.deep.equal([{ guid: GUID, success: false }]);
      expect(failed.calledOnce).to.be.true;
      expect(IITC.portal.details.get(GUID)).to.be.undefined;
    });

    it('treats an error answer or one without a result as a failure', async () => {
      for (const answer of [{ error: 'NOPE' }, {}, null]) {
        fired = [];
        window.postAjax.callsFake((action, params, success) => success(answer));
        await IITC.portal.details.request(GUID).catch(() => {});
        expect(firedHooks('portalDetailLoaded'), JSON.stringify(answer)).to.deep.equal([{ guid: GUID, success: false }]);
      }
    });

    it('asks again when the server answers RETRY, and settles once', async () => {
      let calls = 0;
      window.postAjax.callsFake((action, params, success) => {
        calls++;
        success(calls === 1 ? { error: 'RETRY' } : { result: RESULT });
      });

      await IITC.portal.details.request(GUID);

      expect(calls).to.equal(2);
      expect(firedHooks('portalDetailLoaded').map((d) => d.success)).to.deep.equal([true]);
    });

    it('shares one request between concurrent callers and asks again once it settled', async () => {
      const first = IITC.portal.details.request(GUID);
      const second = IITC.portal.details.request(GUID);
      expect(first).to.equal(second);
      expect(window.postAjax.calledOnce).to.be.true;

      window.postAjax.firstCall.args[2]({ result: RESULT });
      await first;

      succeed();
      await IITC.portal.details.request(GUID);
      expect(window.postAjax.calledTwice).to.be.true;
    });

    it('requests even when fresh details are cached: freshness is up to the caller', () => {
      IITC.portal.details.store(GUID, DECODED);
      IITC.portal.details.request(GUID);
      expect(window.postAjax.calledOnce).to.be.true;
    });

    it('loads the portal image only for a prefetch', async () => {
      const loaded = [];
      globalThis.Image = class {
        set src(url) {
          loaded.push(url);
        }
      };
      renderedPortal.options.data.image = 'portal.png';
      succeed();

      await IITC.portal.details.request(GUID);
      expect(loaded).to.deep.equal([]);

      // a prefetch while a request is pending joins it and loads no image, so wait for it to settle
      await IITC.portal.details.request(GUID, true);
      expect(loaded).to.deep.equal(['portal.png']);
    });

    it('returns a promise with chainable jQuery-style done, fail and always', async () => {
      succeed();
      const promise = IITC.portal.details.request(GUID);
      const done = sinon.spy();
      const always = sinon.spy();
      expect(promise.done(done)).to.equal(promise);
      expect(promise.always(always)).to.equal(promise);
      expect(promise.fail(() => {})).to.equal(promise);
      await promise;
      expect(done.calledOnceWithExactly(renderedPortal.options.data)).to.be.true;
      expect(always.calledOnce).to.be.true;
    });
  });

  describe('selected portal', () => {
    it(`${expected('reloadsSelectedWhenStale') ? 'reloads' : 'does not reload'} the selected portal once its details go stale`, () => {
      window.portals[GUID] = { options: { guid: GUID, data: { latE6: 1, lngE6: 2 } } };
      window.selectedPortal = GUID;
      IITC.portal.details.store(GUID, DECODED);

      clock.tick((expected('detailsFreshAge') + EXPIRE_RUN) * 1000);

      expect(window.postAjax.called).to.equal(expected('reloadsSelectedWhenStale'));
    });
  });

  describe('COMM', () => {
    it(`${expected('commDropsStaleDetails') ? 'drops' : 'keeps'} cached details a newer game message names`, () => {
      window.portals[GUID] = { options: { guid: GUID, data: { latE6: 1000, lngE6: 2000 } } };
      IITC.portal.details.store(GUID, { ...DECODED, timestamp: 100 });
      const message = [
        'plext-guid',
        200,
        {
          plext: {
            plextType: 'SYSTEM_BROADCAST',
            markup: [
              ['PLAYER', { plain: 'agent', team: 'RESISTANCE' }],
              ['TEXT', { plain: ' destroyed a Resonator on ' }],
              ['PORTAL', { name: 'P', latE6: 1000, lngE6: 2000 }],
            ],
          },
        },
      ];

      window.runHooks('commDataAvailable', { channel: 'all', raw: { result: [message] }, result: [message], processed: {} });

      expect(IITC.portal.details.get(GUID) === undefined).to.equal(expected('commDropsStaleDetails'));
    });
  });
});

describe('boundary: portal details and map data', () => {
  let renderer;
  let created;

  // a marker as createPortalEntity uses it
  const fakeMarker = (data, { willUpdate = true } = {}) => ({
    options: { guid: data.guid, data },
    willUpdate: sinon.stub().returns(willUpdate),
    updateDetails: sinon.spy(),
    getDetails: () => data,
    getLatLng: () => new L.LatLng(data.latE6 / 1e6, data.lngE6 / 1e6),
    setLatLng() {},
  });

  // map data for the portal at a timestamp
  const mapEntity = (timestamp) => [GUID, timestamp, { guid: GUID, timestamp, latE6: 1000, lngE6: 2000, level: 8, team: 'E' }];

  beforeEach(() => {
    swapGlobals();
    IITC.portal.details.setup();
    answerDetails();
    window.decodeArray = { portal: (data) => structuredClone(data) };
    renderer = new IITC.map.Renderer();
    renderer.seenPortalsGuid = {};
    sinon.stub(renderer, 'addPortalToMapLayer');
    created = undefined;
    sinon.stub(IITC.portal.marker, 'create').callsFake((latlng, data) => (created = fakeMarker(data)));
  });

  afterEach(() => {
    restoreGlobals();
    sinon.restore();
  });

  it('drops fresh cached details when newer data for a known portal arrives', () => {
    window.portals[GUID] = fakeMarker({ guid: GUID, timestamp: 100, latE6: 1000, lngE6: 2000 });
    IITC.portal.details.store(GUID, { ...DECODED, timestamp: 100 });

    renderer.createPortalEntity(mapEntity(200), 'summary');

    expect(IITC.portal.details.get(GUID)).to.be.undefined;
    expect(firedHooks('portalAdded')).to.have.length(1);
    expect(firedHooks('portalAdded')[0].previousData).to.deep.include({ timestamp: 100 });
  });

  it('keeps cached details when the data brings nothing new', () => {
    window.portals[GUID] = fakeMarker({ guid: GUID, timestamp: 100, latE6: 1000, lngE6: 2000 }, { willUpdate: false });
    IITC.portal.details.store(GUID, { ...DECODED, timestamp: 100 });

    renderer.createPortalEntity(mapEntity(100), 'summary');

    expect(IITC.portal.details.get(GUID)).to.deep.equal({ ...DECODED, timestamp: 100 });
    expect(firedHooks('portalAdded')).to.have.length(0);
  });

  it('gives a new marker the fresh cached details that are not older than its data', () => {
    IITC.portal.details.store(GUID, { ...DECODED, timestamp: 100 });

    renderer.createPortalEntity(mapEntity(100), 'summary');

    expect(created.updateDetails.calledOnceWithExactly({ ...DECODED, timestamp: 100 })).to.be.true;
    expect(window.portals[GUID]).to.equal(created);
  });

  it('drops cached details older than the data of a new marker', () => {
    IITC.portal.details.store(GUID, { ...DECODED, timestamp: 100 });

    renderer.createPortalEntity(mapEntity(200), 'summary');

    expect(IITC.portal.details.get(GUID)).to.be.undefined;
    expect(created.updateDetails.called).to.be.false;
  });
});

describe('boundary: portal markers fill the details cache', () => {
  let marker;
  let setOptions;

  beforeEach(() => {
    swapGlobals();
    IITC.portal.details.setup();
    setOptions = L.setOptions;
    L.setOptions = (obj, options) => Object.assign((obj.options ||= {}), options);
    marker = Object.create(L.PortalMarker.prototype);
    marker.setSelected = () => {};
    marker.setLatLng = () => {};
  });

  afterEach(() => {
    L.setOptions = setOptions;
    restoreGlobals();
    sinon.restore();
  });

  it('stores the details of a marker once they are full (have mods)', () => {
    marker.updateDetails({ guid: GUID, timestamp: 100, level: 8, team: 'E', mods: [null], resonators: [] });
    expect(IITC.portal.details.get(GUID)).to.deep.include({ guid: GUID, timestamp: 100 });
    expect(IITC.portal.details.isFresh(GUID)).to.be.true;
  });

  it('does not store summary details', () => {
    marker.updateDetails({ guid: GUID, timestamp: 100, level: 8, team: 'E' });
    expect(IITC.portal.details.get(GUID)).to.be.undefined;
  });
});

describe('boundary: the sidebar follows portal details', () => {
  let renderDetails;
  let renderToSidebar;

  // collaborators setupSidebar pulls in on its way to its hooks; other suites expect them as they were
  // (some check that IITC.toolbox is missing), so each one is put back afterwards
  const collaborators = [
    [window, 'setupStyles', () => {}],
    [window, 'setupPlayerStat', () => {}],
    [window, 'artifact', { setup: () => {} }],
    [window, 'RegionScoreboardSetup', () => {}],
    [IITC, 'toolbox', { addButton: () => {} }],
  ];
  let replacedCollaborators;
  let replacedDisplay;

  beforeEach(() => {
    swapGlobals();
    replacedCollaborators = collaborators.map(([owner, name, stub]) => {
      const had = Object.hasOwn(owner, name);
      const value = owner[name];
      owner[name] = stub;
      return () => (had ? (owner[name] = value) : delete owner[name]);
    });
    replacedDisplay = IITC.portal.display;
    // stub the display functions, on a copy so a suite that loaded the real ones keeps them
    IITC.portal.display = { ...replacedDisplay, renderDetails: () => {}, renderToSidebar: () => {} };
    renderDetails = sinon.stub(IITC.portal.display, 'renderDetails');
    renderToSidebar = sinon.stub(IITC.portal.display, 'renderToSidebar');

    document.body.innerHTML = '<div id="sidebar"><div id="portaldetails"></div></div>';
    sinon.stub(IITC.utils, 'isSmartphone').returns(true);
    window.setupSidebar();
    window.selectedPortal = GUID;
  });

  afterEach(() => {
    IITC.portal.display = replacedDisplay;
    replacedCollaborators.forEach((restore) => restore());
    restoreGlobals();
    sinon.restore();
  });

  it('renders the selected portal again when it is added or updated from map data', () => {
    window.runHooks('portalAdded', { portal: { options: { guid: 'other' } } });
    expect(renderDetails.called).to.be.false;

    window.runHooks('portalAdded', { portal: { options: { guid: GUID } } });
    expect(renderDetails.calledOnceWithExactly(GUID)).to.be.true;
  });

  it('renders the selected portal into the sidebar once its details loaded', () => {
    const portal = { options: { guid: GUID } };
    window.runHooks('portalDetailLoaded', { guid: GUID, success: false });
    window.runHooks('portalDetailLoaded', { guid: 'other', success: true, portal: {} });
    expect(renderToSidebar.called).to.be.false;

    window.runHooks('portalDetailLoaded', { guid: GUID, success: true, portal });
    expect(renderToSidebar.calledOnceWithExactly(portal)).to.be.true;
  });
});
