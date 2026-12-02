import { describe, it, before, afterEach } from 'mocha';
import { expect } from 'chai';
import sinon from 'sinon';

/* global IITC, L */
/* eslint-disable no-unused-expressions */

/**
 * Boundary of IITC.utils: its members, the legacy window aliases of them, and the helpers the other
 * specs do not cover. Baseline: upstream (see ./deviations.js).
 */

before(async () => {
  await import('../../core/code/utils.js');
});

const LEGACY = {
  getURLParam: 'getURLParam',
  readCookie: 'getCookie',
  writeCookie: 'setCookie',
  eraseCookie: 'deleteCookie',
  digits: 'formatNumber',
  zeroPad: 'zeroPad',
  unixTimeToString: 'unixTimeToString',
  unixTimeToDateTimeString: 'unixTimeToDateTimeString',
  unixTimeToHHmm: 'unixTimeToHHmm',
  formatInterval: 'formatInterval',
  formatDistance: 'formatDistance',
  isTouchDevice: 'isTouchDevice',
  isSmartphone: 'isSmartphone',
  scrollBottom: 'scrollBottom',
  escapeJavascriptString: 'escapeJS',
  escapeHtmlSpecialChars: 'escapeHtml',
  prettyEnergy: 'prettyEnergy',
  uniqueArray: 'uniqueArray',
  genFourColumnTable: 'genFourColumnTable',
  convertTextToTableMagic: 'textToTable',
  clamp: 'clamp',
  clampLatLng: 'clampLatLng',
  clampLatLngBounds: 'clampLatLngBounds',
  pnpoly: 'isPointInPolygon',
  teamStringToId: 'getTeamId',
  isSystemPlayer: 'isSystemPlayer',
};

describe('boundary: IITC.utils', () => {
  afterEach(() => {
    sinon.restore();
  });

  it('has the functions plugins call', () => {
    for (const name of [
      'getURLParam',
      'getCookie',
      'setCookie',
      'deleteCookie',
      'formatNumber',
      'zeroPad',
      'formatTimestamp',
      'unixTimeToString',
      'unixTimeToDateTimeString',
      'unixTimeToHHmm',
      'formatInterval',
      'formatDistance',
      'formatAgo',
      'isTouchDevice',
      'isSmartphone',
      'scrollBottom',
      'createElement',
      'escapeJS',
      'escapeHtml',
      'prettyEnergy',
      'uniqueArray',
      'genFourColumnTable',
      'textToTable',
      'clamp',
      'clampLatLng',
      'clampLatLngBounds',
      'isPointInPolygon',
      'getTeamId',
      'isSystemPlayer',
      '_isVisible',
    ]) {
      expect(IITC.utils[name], name).to.be.a('function');
    }
  });

  it('keeps each legacy global an alias of its IITC.utils function, both ways', () => {
    for (const [legacy, name] of Object.entries(LEGACY)) {
      expect(window[legacy], legacy).to.equal(IITC.utils[name]);
    }
    const saved = IITC.utils.formatNumber;
    try {
      const replaced = () => 'replaced';
      window.digits = replaced;
      expect(IITC.utils.formatNumber).to.equal(replaced);
      IITC.utils.formatNumber = saved;
      expect(window.digits).to.equal(saved);
    } finally {
      IITC.utils.formatNumber = saved;
    }
  });

  it('formats a distance through IITC.utils.formatNumber, as a plugin may replace it', () => {
    sinon.stub(IITC.utils, 'formatNumber').callsFake((n) => `<${n}>`);
    expect(IITC.utils.formatDistance(12345)).to.equal('<12>km');
    expect(IITC.utils.formatDistance(1234)).to.equal('<1.2>km');
    expect(IITC.utils.formatDistance(12.4)).to.equal('<12>m');
    expect(IITC.utils.formatDistance(undefined)).to.equal('');
  });

  it('creates an element with properties, attributes, a dataset and children', () => {
    const onclick = () => {};
    const child = document.createElement('b');
    const element = IITC.utils.createElement(
      'a',
      { className: 'link', href: 'https://example.com/', onclick, dataset: { guid: 'x' }, 'aria-hidden': true, title: null, hidden: false },
      'text',
      null,
      child,
      undefined,
      false
    );
    expect(element.tagName).to.equal('A');
    expect(element.className).to.equal('link');
    expect(element.href).to.equal('https://example.com/');
    expect(element.onclick).to.equal(onclick);
    expect(element.dataset.guid).to.equal('x');
    expect(element.getAttribute('aria-hidden')).to.equal('');
    expect(element.hasAttribute('title')).to.be.false;
    expect(element.hidden).to.be.false;
    expect(Array.from(element.childNodes).map((n) => n.textContent)).to.deep.equal(['text', '']);
    expect(element.lastChild).to.equal(child);
    expect(IITC.utils.createElement('div').outerHTML).to.equal('<div></div>');
  });

  it('measures the scroll left below an element, given as an element, a selector or a jQuery object', () => {
    const element = document.createElement('div');
    element.id = 'scroll-bottom-test';
    Object.defineProperty(element, 'scrollHeight', { value: 500 });
    Object.defineProperty(element, 'clientHeight', { value: 100 });
    Object.defineProperty(element, 'scrollTop', { value: 150, writable: true });
    document.body.append(element);
    try {
      expect(IITC.utils.scrollBottom(element)).to.equal(250);
      expect(IITC.utils.scrollBottom('#scroll-bottom-test')).to.equal(250);
      expect(IITC.utils.scrollBottom($(element))).to.equal(250);
    } finally {
      element.remove();
    }
  });

  it('clamps a position to what Intel accepts', () => {
    expect(IITC.utils.clampLatLng({ lat: 89, lng: 180 })).to.deep.equal([85.051128, 179.999999]);
    expect(IITC.utils.clampLatLng({ lat: -89, lng: -190 })).to.deep.equal([-85.051128, -180]);
    expect(IITC.utils.clampLatLng({ lat: 35, lng: 0 })).to.deep.equal([35, 0]);
  });

  it('clamps bounds through window.clampLatLng, into an L.LatLngBounds', () => {
    const saved = L.LatLngBounds;
    L.LatLngBounds = function (sw, ne) {
      this.sw = sw;
      this.ne = ne;
    };
    try {
      const bounds = IITC.utils.clampLatLngBounds({ getSouthWest: () => ({ lat: -89, lng: -190 }), getNorthEast: () => ({ lat: 10, lng: 20 }) });
      expect(bounds).to.be.an.instanceof(L.LatLngBounds);
      expect(bounds.sw).to.deep.equal([-85.051128, -180]);
      expect(bounds.ne).to.deep.equal([10, 20]);
    } finally {
      L.LatLngBounds = saved;
    }
  });

  it('tells whether a point is in a polygon of points', () => {
    const square = [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 10 },
      { x: 0, y: 10 },
    ];
    expect(IITC.utils.isPointInPolygon(square, { x: 5, y: 5 })).to.equal(true);
    expect(IITC.utils.isPointInPolygon(square, { x: 15, y: 5 })).to.equal(false);
  });

  it('formats time ago, with seconds on request', () => {
    expect(IITC.utils.formatAgo(0, 90061000)).to.equal('1d 1h 1m');
    expect(IITC.utils.formatAgo(0, 90061000, { showSeconds: true })).to.equal('1d 1h 1m 1s');
    expect(IITC.utils.formatAgo(0, 3600000)).to.equal('1h 0m');
    expect(IITC.utils.formatAgo(0, 1000)).to.equal('0m');
  });

  it('deletes a cookie by expiring it', () => {
    IITC.utils.deleteCookie('name');
    expect(document.cookie).to.equal('name=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/');
  });

  it('tells a touch device by Leaflet', () => {
    const saved = L.Browser;
    try {
      L.Browser = { touch: true };
      expect(IITC.utils.isTouchDevice()).to.equal(true);
      L.Browser = { touch: false };
      expect(IITC.utils.isTouchDevice()).to.equal(false);
    } finally {
      L.Browser = saved;
    }
  });
});
