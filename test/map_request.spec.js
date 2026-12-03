import { describe, it, before } from 'mocha';
import { expect } from 'chai';
import sinon from 'sinon';

/* global IITC */
/* eslint-disable no-unused-expressions */

before(async () => {
  globalThis.window.layerChooser = { addOverlay() {} };
  globalThis.IITC.statusbar = { map: { update() {} } };

  await import('../core/code/map.js');
  await import('../core/code/map_cache.js');
  await import('../core/code/map_renderer.js');
  await import('../core/code/map_debug.js');
  await import('../core/code/map_tiles.js');
  await import('../core/code/map_request.js');
});

describe('IITC.map.Request', () => {
  it('wires up cache, renderer and debug tiles on construction', () => {
    const req = new IITC.map.Request();
    expect(req.cache).to.be.instanceOf(IITC.map.Cache);
    expect(req.renderer).to.be.instanceOf(IITC.map.Renderer);
    expect(req.debugTiles).to.be.instanceOf(IITC.map.DebugTiles);
    expect(req.render).to.equal(req.renderer);
  });

  it('sets an initial startup status', () => {
    const req = new IITC.map.Request();
    expect(req.getStatus().short).to.equal('startup');
  });

  it('setStatus / getStatus round-trip', () => {
    const req = new IITC.map.Request();
    req.setStatus('loading', 'Tiles: 1 loaded', 0.5);
    expect(req.getStatus()).to.deep.equal({ short: 'loading', long: 'Tiles: 1 loaded', progress: 0.5 });
  });

  it('setStatus notifies the status bar', () => {
    const req = new IITC.map.Request();
    IITC.statusbar.map.update = sinon.spy(); // reset after the constructor's own setStatus call
    req.setStatus('loading');
    expect(IITC.statusbar.map.update.calledOnce).to.be.true;
  });
});

describe('IITC.map.Request map data cache', () => {
  // a portal message of COMM at a position
  const message = (time, latE6, lngE6) => ['m', time, { plext: { plextType: 'SYSTEM_BROADCAST', markup: [['PORTAL', { latE6, lngE6 }]] } }];
  const tileOf = (params, lat, lng) => IITC.map.tiles.pointToTileId(params, IITC.map.tiles.lngToTile(lng, params), IITC.map.tiles.latToTile(lat, params));

  let params;
  before(() => {
    window.niantic_params ||= {};
    IITC.map.tiles.setupParams();
    params = IITC.map.tiles.getMapZoomParameters(15);
  });

  it('keeps tiles fresh for 15 minutes by default, and stale ones for a week', () => {
    const req = new IITC.map.Request();
    expect(req.cache.REQUEST_CACHE_FRESH_AGE).to.equal(15 * 60);
    expect(req.cache.REQUEST_CACHE_MAX_AGE).to.equal(7 * 24 * 60 * 60);
    req.applyFreshAge(30);
    expect(req.cache.REQUEST_CACHE_FRESH_AGE).to.equal(30 * 60);
  });

  it('marks stale the tile of a portal COMM names, and brings a refresh in the view closer', () => {
    const req = new IITC.map.Request();
    const id = tileOf(params, 36.1, 140.1);
    const other = tileOf(params, 35, 139);
    req.cache.store(id, { gameEntities: [] });
    req.cache.store(other, { gameEntities: [] });
    req.fetchedDataParams = { bounds: { contains: () => true } };
    req.timer = 1;
    req.timerExpectedTimeoutTime = Date.now() + 300 * 1000;
    req.refreshOnTimeout = sinon.spy();
    req.onCommData({ result: [message(Date.now() + 1, 36100000, 140100000)] });
    expect(req.cache.isFresh(id)).to.be.false;
    expect(req.cache.get(id)).to.deep.equal({ gameEntities: [] });
    expect(req.cache.isFresh(other)).to.be.true;
    expect(req.refreshOnTimeout.calledOnceWith(req.COMM_REFRESH)).to.be.true;
  });

  it('marks stale, for a destruction, the tiles of the other portals of the links and fields at the portal named', () => {
    const req = new IITC.map.Request();
    const at = tileOf(params, 36.1, 140.1);
    const linked = tileOf(params, 35, 139);
    const fieldCorner = tileOf(params, 34, 138);
    const away = tileOf(params, 33, 137);
    for (const id of [at, linked, fieldCorner, away]) req.cache.store(id, { gameEntities: [] });
    const { links, fields } = window;
    window.links = { l: { options: { data: { oLatE6: 36100000, oLngE6: 140100000, dLatE6: 35000000, dLngE6: 139000000 } } } };
    window.fields = {
      f: {
        options: {
          data: {
            points: [
              { latE6: 35000000, lngE6: 139000000 },
              { latE6: 36100000, lngE6: 140100000 },
              { latE6: 34000000, lngE6: 138000000 },
            ],
          },
        },
      },
    };
    const destroyed = (time) => [
      'm',
      time,
      {
        plext: {
          plextType: 'SYSTEM_BROADCAST',
          markup: [
            ['PLAYER', { plain: 'agent' }],
            ['TEXT', { plain: ' destroyed a Control Field @' }],
            ['PORTAL', { latE6: 36100000, lngE6: 140100000 }],
          ],
        },
      },
    ];
    try {
      req.onCommData({ result: [message(Date.now() + 1, 36100000, 140100000)] });
      expect([req.cache.isFresh(at), req.cache.isFresh(linked), req.cache.isFresh(fieldCorner)]).to.deep.equal([false, true, true]);
      req.onCommData({ result: [destroyed(Date.now() + 1)] });
      expect([req.cache.isFresh(linked), req.cache.isFresh(fieldCorner), req.cache.isFresh(away)]).to.deep.equal([false, false, true]);
    } finally {
      Object.assign(window, { links, fields });
    }
  });

  it('leaves the refresh alone for a change out of the view', () => {
    const req = new IITC.map.Request();
    req.cache.store(tileOf(params, 36.1, 140.1), {});
    req.fetchedDataParams = { bounds: { contains: () => false } };
    req.timer = 1;
    req.timerExpectedTimeoutTime = Date.now() + 300 * 1000;
    req.refreshOnTimeout = sinon.spy();
    req.onCommData({ result: [message(Date.now() + 1, 36100000, 140100000)] });
    expect(req.refreshOnTimeout.called).to.be.false;
  });
});

describe('IITC.map.Request render pass', () => {
  // a request whose renderer only records what it is given; the stale data of a tile is shown while it loads
  const pass = () => {
    const req = new IITC.map.Request();
    const seen = {};
    req.renderer = {
      seenPortalsGuid: {},
      seenLinksGuid: seen,
      seenFieldsGuid: {},
      processDeletedGameEntityGuids() {},
      processGameEntities(ents) {
        for (const ent of ents) seen[ent[0]] = true;
      },
      endRenderPass: sinon.spy(() => ({ ...seen })),
    };
    req.debugTiles = { setState() {} };
    req.startQueueTimer = () => {};
    req.setStatus = () => {};
    req.refreshOnTimeout = () => {};
    req.renderQueue = [];
    req.queuedTiles = {};
    return req;
  };
  const tile = (...guids) => ({ gameEntities: guids.map((guid) => [guid, 0, ['e']]) });
  // the map, as much as queueing tiles and ending a pass read of it
  const withMap = (fn) => {
    const map = window.map;
    const point = { x: 0, y: 0, subtract: () => point };
    window.map = { project: () => point, getCenter: () => ({}), getZoom: () => 15 };
    try {
      fn();
    } finally {
      window.map = map;
    }
  };
  const stalePreview = (req, id, data) => {
    req.cache.store(id, data);
    req.cache.markStale(id);
    withMap(() => req.queueTiles([{ tile_id: id, latNorth: 1, latSouth: 0, lngWest: 0, lngEast: 1 }], 15));
    req.queuedTiles = {};
  };

  it('does not keep what stale data showed, once its tile comes back without it', () => {
    const req = pass();
    stalePreview(req, 'a', tile('link1', 'link2'));
    req.pushRenderQueue('a', tile('link2'), 'ok');
    withMap(() => req.processRenderQueue());
    expect(Object.keys(req.renderer.endRenderPass.firstCall.returnValue)).to.deep.equal(['link2']);
  });

  it('keeps it when another tile still has it, or when the tile could only give the stale data', () => {
    const req = pass();
    stalePreview(req, 'a', tile('link1', 'link2'));
    stalePreview(req, 'b', tile('link3'));
    req.pushRenderQueue('a', tile('link2'), 'ok');
    req.pushRenderQueue('c', tile('link1'), 'cache-fresh');
    req.pushRenderQueue('b', tile('link3'), 'cache-stale');
    withMap(() => req.processRenderQueue());
    expect(Object.keys(req.renderer.endRenderPass.firstCall.returnValue).sort()).to.deep.equal(['link1', 'link2', 'link3']);
  });
});

describe('IITC.map map-class legacy aliases', () => {
  it('keeps window.MapDataRequest and window.Render pointing at the classes', () => {
    expect(window.MapDataRequest).to.equal(IITC.map.Request);
    expect(window.Render).to.equal(IITC.map.Renderer);
    expect(window.RenderDebugTiles).to.equal(IITC.map.DebugTiles);
  });
});
