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

describe('IITC.map map-class legacy aliases', () => {
  it('keeps window.MapDataRequest and window.Render pointing at the classes', () => {
    expect(window.MapDataRequest).to.equal(IITC.map.Request);
    expect(window.Render).to.equal(IITC.map.Renderer);
    expect(window.RenderDebugTiles).to.equal(IITC.map.DebugTiles);
  });
});
