import { describe, it, before, after, beforeEach, afterEach } from 'mocha';
import { expect } from 'chai';
import sinon from 'sinon';
import { realLeaflet, createMap } from './_leaflet.js';
import { expected } from './deviations.js';

/* global IITC */

/**
 * Boundary of the map data requests and their cache, as plugins and the user see them: which data tiles are
 * fetched with getEntities, when cached tiles are used instead, what is rendered while tiles load or fail, and
 * the hooks of a refresh. The renderer is a stand-in that records the entities it is given.
 * Baseline: upstream (see ./deviations.js).
 */

const { L, window: win } = realLeaflet();

before(async () => {
  const stubL = globalThis.L;
  globalThis.L = L;
  globalThis.window.niantic_params ||= {};
  globalThis.IITC.statusbar ||= {};
  globalThis.IITC.statusbar.map ||= { update() {} };
  try {
    await import('../../core/code/map.js');
    await import('../../core/code/map_cache.js');
    await import('../../core/code/map_renderer.js');
    await import('../../core/code/map_debug.js');
    await import('../../core/code/map_tiles.js');
    await import('../../core/code/map_request.js');
  } finally {
    globalThis.L = stubL;
  }
});

const MINUTE = 60 * 1000;

describe('boundary: map data requests and cache', () => {
  let saved;
  let clock;
  let map;
  let req;
  let calls; // getEntities requests: { tileKeys, success, failure }
  let rendered; // guids of the entities given to the renderer, in order
  let hooks;
  let handlers; // functions added with addHook, by hook name

  before(() => {
    saved = {
      L: globalThis.L,
      map: window.map,
      postAjax: window.postAjax,
      runHooks: window.runHooks,
      isIdle: window.isIdle,
      dialog: window.dialog,
      layerChooser: window.layerChooser,
      addHook: window.addHook,
      addResumeFunction: window.addResumeFunction,
    };
    globalThis.L = L;
    window.layerChooser ||= { addOverlay() {} };
    window.dialog = () => {};
    IITC.map.tiles.setupParams();
  });
  after(() => {
    globalThis.L = saved.L;
    const globals = { ...saved };
    delete globals.L;
    Object.assign(window, globals);
  });

  beforeEach(() => {
    clock = sinon.useFakeTimers({ now: Date.UTC(2026, 0, 1), toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
    // a small view at zoom 17: a handful of data tiles
    map = createMap(L, win, { width: 300, height: 300, zoom: 17 });
    window.map = map;
    window.isIdle = () => false;
    hooks = [];
    window.runHooks = (name, data) => hooks.push([name, data]);
    handlers = {};
    window.addHook = (name, fn) => (handlers[name] ||= []).push(fn);
    window.addResumeFunction = () => {};
    calls = [];
    window.postAjax = (action, data, success, failure) => {
      if (action === 'getEntities') calls.push({ tileKeys: data.tileKeys, success, failure });
    };

    req = new IITC.map.Request();
    // the specs start each refresh themselves
    req.refreshOnTimeout = () => {};
    rendered = [];
    req.renderer = {
      startRenderPass() {},
      endRenderPass() {},
      processDeletedGameEntityGuids() {},
      processGameEntities(entities) {
        for (const ent of entities) rendered.push(ent[0]);
      },
    };
  });
  afterEach(() => {
    req.cache.stopExpireInterval();
    req.clearTimeout();
    clock.restore();
    map.remove();
  });

  // one portal entity per tile, named after the tile and the answer
  const entityOf = (tile, tag = 'v1') => [`${tile}:${tag}`, Date.now(), ['p']];
  const answer = (call, tag) => {
    const result = { map: {} };
    for (const tile of call.tileKeys) result.map[tile] = { gameEntities: [entityOf(tile, tag)] };
    call.success({ result });
  };
  const fail = (call) => call.success({ result: { map: Object.fromEntries(call.tileKeys.map((tile) => [tile, { error: 'ERROR' }])) } });
  // a refresh, as the refresh timer starts it, run until its requests are sent
  const refresh = () => {
    calls = [];
    rendered = [];
    req.refresh();
    clock.tick(req.DOWNLOAD_DELAY * 1000 + 10);
  };
  // lets the render queue and the request queue run
  const settle = () => {
    for (let i = 0; i < 50; i++) clock.tick(1000);
  };
  const requestedTiles = () => calls.flatMap((call) => call.tileKeys);
  const refreshEnds = () => hooks.filter(([name]) => name === 'mapDataRefreshEnd').length;
  // a first refresh, fully answered
  const loadAll = (tag = 'v1') => {
    refresh();
    for (const call of calls) answer(call, tag);
    settle();
    return requestedTiles();
  };

  it('fetches every data tile of the view with getEntities, and renders what comes back', () => {
    const tiles = loadAll();
    expect(tiles.length).to.be.at.least(1);
    expect(new Set(tiles).size).to.equal(tiles.length);
    expect(rendered.sort()).to.deep.equal(tiles.map((tile) => `${tile}:v1`).sort());
    expect(hooks.map(([name]) => name)).to.include.members(['mapDataRefreshStart', 'requestFinished', 'mapDataRefreshEnd']);
  });

  it('renders the tiles from the cache, with no request, while they are fresh', () => {
    const tiles = loadAll();
    const ends = refreshEnds();
    clock.tick(MINUTE);
    refresh();
    settle();
    expect(calls).to.have.length(0);
    expect(rendered.sort()).to.deep.equal(tiles.map((tile) => `${tile}:v1`).sort());
    expect(refreshEnds()).to.equal(ends + 1);
  });

  it('fetches the tiles again once their fresh age has passed', () => {
    const tiles = loadAll();
    const freshAge = expected('mapDataFreshAge') * 1000;
    clock.tick(freshAge - MINUTE);
    refresh();
    settle();
    expect(calls, 'still fresh').to.have.length(0);
    clock.tick(2 * MINUTE);
    refresh();
    expect(requestedTiles().sort()).to.deep.equal([...tiles].sort());
    for (const call of calls) answer(call, 'v2');
    settle();
    expect(rendered).to.include(`${tiles[0]}:v2`);
  });

  it('shows the stale tiles while they are fetched again, as the fork does', () => {
    const tiles = loadAll();
    clock.tick(expected('mapDataFreshAge') * 1000 + MINUTE);
    refresh();
    settle();
    // nothing answered yet
    expect(calls.length).to.be.at.least(1);
    expect(rendered.includes(`${tiles[0]}:v1`)).to.equal(expected('mapDataStaleWhileLoading'));
  });

  it('falls back to the stale tile when fetching it again keeps failing', () => {
    const tiles = loadAll();
    clock.tick(expected('mapDataFreshAge') * 1000 + MINUTE);
    req.MAX_TILE_RETRIES = 0;
    refresh();
    rendered = [];
    for (const call of calls) fail(call);
    settle();
    expect(rendered).to.include(`${tiles[0]}:v1`);
  });

  it('keeps a stale tile until its max age, to fall back to', () => {
    const tiles = loadAll();
    req.cache.startExpireInterval(15);
    clock.tick(expected('mapDataMaxAge') * 1000 - MINUTE);
    req.MAX_TILE_RETRIES = 0;
    refresh();
    rendered = [];
    for (const call of calls) fail(call);
    settle();
    expect(rendered).to.include(`${tiles[0]}:v1`);
  });

  it('forgets tiles past their max age: a failing tile then has nothing to show', () => {
    loadAll();
    req.cache.startExpireInterval(15);
    clock.tick(expected('mapDataMaxAge') * 1000 + MINUTE);
    req.MAX_TILE_RETRIES = 0;
    refresh();
    rendered = [];
    for (const call of calls) fail(call);
    settle();
    expect(rendered).to.have.length(0);
  });

  // the center of a data tile, as a COMM message names a portal: by its position in E6
  const centerOf = (tile) => {
    const [zoom, x, y] = tile.split('_').map(Number);
    const params = IITC.map.tiles.getMapZoomParameters(zoom);
    const lat = (IITC.map.tiles.tileToLat(y, params) + IITC.map.tiles.tileToLat(y + 1, params)) / 2;
    const lng = (IITC.map.tiles.tileToLng(x, params) + IITC.map.tiles.tileToLng(x + 1, params)) / 2;
    return { latE6: Math.round(lat * 1e6), lngE6: Math.round(lng * 1e6) };
  };
  const comm = (tile, time, plextType = 'SYSTEM_BROADCAST') => {
    const plext = {
      plextType,
      markup: [
        ['PLAYER', { plain: 'agent' }],
        ['TEXT', { plain: ' captured ' }],
        ['PORTAL', { name: 'P', ...centerOf(tile) }],
      ],
    };
    for (const fn of handlers.commDataAvailable || []) fn({ channel: 'all', result: [['msg', time, { plext }]], processed: {} });
  };

  it('fetches again a fresh tile that COMM shows a change in, as the fork does', () => {
    req.start();
    const tiles = loadAll();
    clock.tick(MINUTE);
    comm(tiles[0], Date.now() - 1000);
    refresh();
    expect(requestedTiles()).to.deep.equal(expected('commMarksTilesStale') ? [tiles[0]] : []);
  });

  it('keeps a tile that COMM names, when the message is older than the tile, or is chat', () => {
    req.start();
    const tiles = loadAll();
    clock.tick(MINUTE);
    comm(tiles[0], Date.now() - 2 * MINUTE);
    comm(tiles[0], Date.now() - 1000, 'PLAYER_GENERATED');
    refresh();
    expect(requestedTiles()).to.deep.equal([]);
  });

  // the fork keeps tiles in a store beyond memory (IndexedDB in a browser), and brings them back as needed
  describe('kept in a store', () => {
    const memoryStore = () => {
      const data = new Map();
      const index = new Map();
      return {
        data,
        loadIndex: async () => [...index.values()],
        getMany: async (keys) => keys.filter((key) => data.has(key)).map((key) => data.get(key)),
        async write({ entries, index: metas, deletes }) {
          for (const entry of entries) data.set(entry.key, entry);
          for (const meta of metas) index.set(meta.key, meta);
          for (const key of deletes) {
            data.delete(key);
            index.delete(key);
          }
        },
        clear: async () => {},
      };
    };
    // lets the promises of the store settle between the fake timers
    const settleAsync = async () => {
      for (let i = 0; i < 20; i++) {
        await Promise.resolve();
        clock.tick(200);
      }
    };

    // a refresh, fully answered, once the store has been looked in
    const loadAllAsync = async () => {
      calls = [];
      req.refresh();
      await settleAsync();
      clock.tick(req.DOWNLOAD_DELAY * 1000 + 10);
      for (const call of calls) answer(call, 'v1');
      settle();
      return requestedTiles();
    };

    it('renders tiles the memory let go from the store, with no request while they are fresh', async function () {
      if (!req.cache.attachStore) this.skip();
      await req.cache.attachStore(memoryStore());
      const tiles = await loadAllAsync();
      expect(tiles.length).to.be.at.least(1);
      await req.cache.flush();
      // memory lets every tile go
      req.cache.REQUEST_CACHE_MAX_ITEMS = 0;
      req.cache.runExpire();
      req.cache.REQUEST_CACHE_MAX_ITEMS = 100;
      calls = [];
      rendered = [];
      req.refresh();
      await settleAsync();
      settle();
      expect(calls).to.have.length(0);
      expect(rendered.sort()).to.deep.equal(tiles.map((tile) => `${tile}:v1`).sort());
    });

    it('lets a newer refresh take over while stored tiles load', async function () {
      if (!req.cache.attachStore) this.skip();
      await req.cache.attachStore(memoryStore());
      await loadAllAsync();
      calls = [];
      rendered = [];
      req.refresh();
      req.refresh();
      await settleAsync();
      settle();
      // the tiles of one refresh, not of two
      expect(rendered.length).to.equal(new Set(rendered).size);
    });
  });
});
