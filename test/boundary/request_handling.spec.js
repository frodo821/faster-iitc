import { describe, it, before, beforeEach, afterEach } from 'mocha';
import { expect } from 'chai';
import sinon from 'sinon';

/* global IITC */
/* eslint-disable no-unused-expressions */

/**
 * Boundary of the map request bookkeeping: window.requests (add, remove, abort, the refresh functions),
 * window.activeRequests and the status counters, and window.startRefreshTimeout.
 * Baseline: upstream (see ./deviations.js).
 *
 * The module replaces mocks other specs rely on, so its globals are put in place for each test only.
 */

const KEYS = [
  'activeRequests',
  'failedRequestCount',
  'statusTotalMapTiles',
  'statusCachedMapTiles',
  'statusSuccessMapTiles',
  'statusStaleMapTiles',
  'statusErrorMapTiles',
  'requests',
  'startRefreshTimeout',
];

const pick = (keys) => Object.fromEntries(keys.map((key) => [key, window[key]]));

let real;

describe('boundary: request handling', () => {
  let saved;
  let clock;
  let update;

  before(async () => {
    const mocks = pick(KEYS);
    await import('../../core/code/request_handling.js');
    real = pick(KEYS);
    Object.assign(window, mocks);
  });

  beforeEach(() => {
    saved = {
      ...pick([...KEYS, 'isIdle', 'refreshTimeout', 'REFRESH', 'MINIMUM_OVERRIDE_REFRESH', 'ZOOM_LEVEL_ADJ']),
      statusbar: IITC.statusbar,
      getZoom: window.map.getZoom,
    };
    Object.assign(window, real);
    window.activeRequests = [];
    window.failedRequestCount = 0;
    window.requests._lastRefreshTime = 0;
    window.requests._onRefreshFunctions = [];
    window.REFRESH = 30;
    window.MINIMUM_OVERRIDE_REFRESH = 10;
    window.ZOOM_LEVEL_ADJ = 5;
    window.map.getZoom = () => 15;
    window.isIdle = () => false;
    update = sinon.spy();
    IITC.statusbar = { map: { update } };
    clock = sinon.useFakeTimers({ now: 1000000, toFake: ['setTimeout', 'clearTimeout', 'Date'] });
  });

  afterEach(() => {
    clock.restore();
    sinon.restore();
    const { statusbar, getZoom, ...globals } = saved;
    Object.assign(window, globals);
    IITC.statusbar = statusbar;
    window.map.getZoom = getZoom;
  });

  it('starts with no requests and zeroed counters', () => {
    expect(real.activeRequests).to.be.an('array');
    expect(real.failedRequestCount).to.equal(0);
    expect(real.statusTotalMapTiles).to.equal(0);
    expect(real.statusCachedMapTiles).to.equal(0);
    expect(real.statusSuccessMapTiles).to.equal(0);
    expect(real.statusStaleMapTiles).to.equal(0);
    expect(real.statusErrorMapTiles).to.equal(0);
  });

  it('keeps window.requests a function, with its members on it', () => {
    expect(window.requests).to.be.a('function');
    expect(window.requests()).to.be.undefined;
    for (const name of ['add', 'remove', 'abort', 'addRefreshFunction', '_callOnRefreshFunctions']) {
      expect(window.requests[name], name).to.be.a('function');
    }
  });

  it('adds and removes requests in window.activeRequests, updating the status bar', () => {
    const a = { abort() {} };
    const b = { abort() {} };
    window.requests.add(a);
    window.requests.add(b);
    expect(window.activeRequests).to.deep.equal([a, b]);
    expect(update.callCount).to.equal(2);
    window.requests.remove(a);
    expect(window.activeRequests).to.deep.equal([b]);
    expect(update.callCount).to.equal(3);
  });

  it('aborts every request, and starts a new list with no failures', () => {
    const a = { abort: sinon.spy() };
    const b = { abort: sinon.spy() };
    const list = [a, null, b];
    window.activeRequests = list;
    window.failedRequestCount = 3;
    window.requests.abort();
    expect(a.abort.calledOnce).to.be.true;
    expect(b.abort.calledOnce).to.be.true;
    expect(window.activeRequests).to.deep.equal([]);
    expect(window.activeRequests).to.not.equal(list);
    expect(window.failedRequestCount).to.equal(0);
    expect(update.called).to.be.true;
  });

  it('refreshes after REFRESH seconds, more when zoomed out', () => {
    const refresh = sinon.spy();
    window.requests.addRefreshFunction(refresh);
    window.startRefreshTimeout();
    expect(window.refreshTimeout).to.exist;
    // 30 s, and 5 s for each zoom level below 18
    clock.tick(45 * 1000 - 1);
    expect(refresh.called).to.be.false;
    clock.tick(1);
    expect(refresh.calledOnce).to.be.true;
  });

  it('refreshes after the override, but not sooner than MINIMUM_OVERRIDE_REFRESH after the last refresh', () => {
    const refresh = sinon.spy();
    window.requests.addRefreshFunction(refresh);
    window.requests._lastRefreshTime = Date.now() - 4000;
    window.startRefreshTimeout(500);
    clock.tick(6000 - 1);
    expect(refresh.called).to.be.false;
    clock.tick(1);
    expect(refresh.calledOnce).to.be.true;

    window.requests._lastRefreshTime = Date.now() - 60000;
    window.startRefreshTimeout(500);
    clock.tick(500);
    expect(refresh.calledTwice).to.be.true;
  });

  it('keeps one timeout queued, and none with -1', () => {
    const refresh = sinon.spy();
    window.requests.addRefreshFunction(refresh);
    window.startRefreshTimeout();
    window.startRefreshTimeout();
    clock.tick(45 * 1000);
    expect(refresh.calledOnce).to.be.true;

    window.startRefreshTimeout(-1);
    clock.tick(10 * 60 * 1000);
    expect(refresh.calledOnce).to.be.true;
  });

  it('runs the refresh functions in order, noting the time and queueing the next refresh', () => {
    const calls = [];
    window.requests.addRefreshFunction(() => calls.push('a'));
    window.requests.addRefreshFunction(() => calls.push('b'));
    expect(window.requests._onRefreshFunctions).to.have.length(2);
    window.requests._callOnRefreshFunctions();
    expect(calls).to.deep.equal(['a', 'b']);
    expect(window.requests._lastRefreshTime).to.equal(Date.now());
    clock.tick(45 * 1000);
    expect(calls).to.deep.equal(['a', 'b', 'a', 'b']);
  });

  it('runs no refresh function while idle, but queues the next refresh', () => {
    const refresh = sinon.spy();
    window.requests.addRefreshFunction(refresh);
    window.isIdle = () => true;
    window.requests._callOnRefreshFunctions();
    expect(refresh.called).to.be.false;
    expect(window.requests._lastRefreshTime).to.equal(0);
    window.isIdle = () => false;
    clock.tick(45 * 1000);
    expect(refresh.calledOnce).to.be.true;
  });
});
