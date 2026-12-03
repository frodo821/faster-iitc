import { describe, it, before, after, beforeEach, afterEach } from 'mocha';
import { expect } from 'chai';
import sinon from 'sinon';
import { realLeaflet } from '../boundary/_leaflet.js';

/* global IITC */
/* eslint-disable no-unused-expressions */

window.plugin = window.plugin || {};
await import('../../plugins/distance-to-portal.js');

const distanceToPortal = window.plugin.distanceToPortal;
const { L: realL } = realLeaflet();

describe('distance-to-portal', () => {
  let stubL;
  let replaced;

  before(() => {
    stubL = globalThis.L;
    globalThis.L = realL;
    realL.DivIcon.ColoredSvg ||= realL.DivIcon.extend({});
  });

  after(() => {
    globalThis.L = stubL;
  });

  beforeEach(() => {
    localStorage.clear();
    document.body.innerHTML = '';
    replaced = {
      addHook: window.addHook,
      portals: window.portals,
      selectedPortal: window.selectedPortal,
      zeroPad: window.zeroPad,
      map: window.map,
      portalslist: window.plugin.portalslist,
      utils: IITC.utils,
    };
    IITC.utils = { ...IITC.utils, isTouchDevice: () => false };
    window.addHook = sinon.spy();
    window.zeroPad = (number, pad) => String(number).padStart(pad, '0');
    window.map = { addLayer: sinon.spy(), removeLayer: sinon.spy(), getCenter: () => realL.latLng(1, 2) };
    delete window.plugin.portalslist;
  });

  afterEach(() => {
    Object.assign(window, {
      addHook: replaced.addHook,
      portals: replaced.portals,
      selectedPortal: replaced.selectedPortal,
      zeroPad: replaced.zeroPad,
      map: replaced.map,
    });
    IITC.utils = replaced.utils;
    if (replaced.portalslist) window.plugin.portalslist = replaced.portalslist;
    document.head.querySelectorAll('style').forEach((style) => style.remove());
    sinon.restore();
  });

  describe('formatDistance', () => {
    it('gives metres below 1km, tenths of km below 10km, and whole km above', () => {
      const format = distanceToPortal.formatDistance;
      expect(format(0)).to.equal('0m');
      expect(format(12.4)).to.equal('12m');
      expect(format(999.4)).to.equal('999m');
      expect(format(1000)).to.equal('1km');
      expect(format(1049)).to.equal('1km');
      expect(format(1050)).to.equal('1.1km');
      expect(format(9949)).to.equal('9.9km');
      expect(format(10000)).to.equal('10km');
      expect(format(123456)).to.equal('123km');
    });
  });

  describe('stored location', () => {
    it('reads the location stored as {lat, lng}', () => {
      localStorage.setItem('plugin-distance-to-portal', '{"lat":35.5,"lng":139.25}');
      distanceToPortal.setup();
      expect(distanceToPortal.currentLoc).to.be.instanceOf(realL.LatLng);
      expect([distanceToPortal.currentLoc.lat, distanceToPortal.currentLoc.lng]).to.deep.equal([35.5, 139.25]);
      expect(distanceToPortal.currentLocMarker).to.be.null;
      expect(window.addHook.calledOnceWith('portalDetailsUpdated', distanceToPortal.addDistance)).to.be.true;
      expect(document.head.querySelector('style').type).to.equal('text/css');
    });

    it('has no location when none or nothing readable is stored', () => {
      distanceToPortal.setup();
      expect(distanceToPortal.currentLoc).to.be.null;
      localStorage.setItem('plugin-distance-to-portal', 'not json');
      distanceToPortal.setup();
      expect(distanceToPortal.currentLoc).to.be.null;
    });

    it('stores the location as the marker is dragged, and removes the marker on the next call', () => {
      // no portal selected: other specs may have taken window.portals away
      window.portals = {};
      distanceToPortal.setup();
      distanceToPortal.setLocation();
      const marker = distanceToPortal.currentLocMarker;
      expect(window.map.addLayer.calledOnceWith(marker)).to.be.true;
      expect(marker.options.draggable).to.be.true;
      expect(marker.getTooltip().getContent()).to.equal('Drag to change current location');
      expect([distanceToPortal.currentLoc.lat, distanceToPortal.currentLoc.lng]).to.deep.equal([1, 2]);

      marker.setLatLng([3.5, 4.25]);
      marker.fire('drag');
      expect(localStorage.getItem('plugin-distance-to-portal')).to.equal('{"lat":3.5,"lng":4.25}');
      expect(distanceToPortal.currentLoc.lat).to.equal(3.5);

      distanceToPortal.setLocation();
      expect(window.map.removeLayer.calledOnceWith(marker)).to.be.true;
      expect(distanceToPortal.currentLocMarker).to.be.null;
    });
  });

  describe('sidebar', () => {
    beforeEach(() => {
      document.body.innerHTML = '<div id="resodetails"></div><div id="after"></div>';
      window.portals = { guid: { getLatLng: () => realL.latLng(1, 1) } };
      window.selectedPortal = 'guid';
    });

    it('shows the distance and bearing after the resonators', () => {
      distanceToPortal.currentLoc = realL.latLng(0, 0);
      distanceToPortal.currentLoc.bearingTo = () => 45;
      distanceToPortal.currentLoc.bearingWordTo = () => 'NE';
      distanceToPortal.addDistance();

      const div = document.getElementById('resodetails').nextElementSibling;
      expect(div.id).to.equal('portal-distance');
      expect(div.title).to.equal('Double-click to set/change current location');
      expect(div.nextElementSibling.id).to.equal('after');
      expect(div.textContent).to.equal('Distance: 157km  045° NE');
      const arrow = div.querySelector('span');
      expect(arrow.className).to.equal('portal-distance-bearing');
      expect(arrow.style.transform).to.equal('rotate(45deg)');
      expect(div.childNodes.length).to.equal(3);
    });

    it('says when no location is set', () => {
      distanceToPortal.currentLoc = null;
      distanceToPortal.addDistance();
      expect(document.getElementById('portal-distance').textContent).to.equal('Location not set');
    });

    it('sets the location on double click', () => {
      distanceToPortal.currentLoc = null;
      distanceToPortal.currentLocMarker = null;
      const setLocation = sinon.stub(distanceToPortal, 'setLocation');
      distanceToPortal.addDistance();
      document.getElementById('portal-distance').dispatchEvent(new document.defaultView.MouseEvent('dblclick', { bubbles: true }));
      expect(setLocation.calledOnce).to.be.true;
    });
  });

  describe('portals list', () => {
    it('adds a distance column', () => {
      window.plugin.portalslist = { fields: [] };
      distanceToPortal.setupPortalsList();
      const field = window.plugin.portalslist.fields[0];
      expect(field.title).to.equal('Dist');

      distanceToPortal.currentLoc = realL.latLng(0, 0);
      expect(field.value({ getLatLng: () => realL.latLng(0, 0.001) })).to.be.closeTo(111.2, 0.1);
      distanceToPortal.currentLoc = null;
      expect(field.value({})).to.equal(0);

      const cell = document.createElement('td');
      field.format(cell, {}, 1500);
      expect(cell.className).to.equal('alignR');
      expect(cell.textContent).to.equal('1.5km');
      field.format(cell, {}, 0);
      expect(cell.textContent).to.equal('-');
    });
  });
});
