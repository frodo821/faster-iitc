import { describe, it, before, after, beforeEach, afterEach } from 'mocha';
import { expect } from 'chai';
import sinon from 'sinon';
import { realLeaflet } from '../boundary/_leaflet.js';

/* eslint-disable no-unused-expressions */

window.plugin = window.plugin || {};
await import('../../plugins/user-location.js');

const userLocation = window.plugin.userLocation;
const { L: realL } = realLeaflet();

describe('user-location', () => {
  let stubL;
  let replaced;
  let center;
  let zoom;

  before(() => {
    stubL = globalThis.L;
    globalThis.L = realL;
  });

  after(() => {
    globalThis.L = stubL;
  });

  beforeEach(() => {
    replaced = {
      map: window.map,
      runHooks: window.runHooks,
      pluginCreateHook: window.pluginCreateHook,
      addLayerGroup: window.addLayerGroup,
      PLAYER: window.PLAYER,
      app: window.app,
      isApp: window.isApp,
      distanceToPortal: window.plugin.distanceToPortal,
    };
    center = realL.latLng(35, 139);
    zoom = 15;
    window.map = {
      on: sinon.spy(),
      addLayer: sinon.spy(),
      removeLayer: sinon.spy(),
      getZoom: () => zoom,
      getCenter: () => center,
      getBoundsZoom: sinon.stub().returns(19),
      setView: sinon.spy(),
      getBounds: () => realL.latLngBounds([34, 138], [36, 140]),
    };
    window.runHooks = sinon.spy();
    window.pluginCreateHook = sinon.spy();
    window.addLayerGroup = sinon.spy();
    window.PLAYER = { team: 'RESISTANCE' };
    window.app = { setFollowMode: sinon.spy() };
    window.isApp = true;
    delete window.plugin.distanceToPortal;
    userLocation.follow = false;
  });

  afterEach(() => {
    Object.assign(window, replaced);
    if (replaced.distanceToPortal) window.plugin.distanceToPortal = replaced.distanceToPortal;
    document.head.querySelectorAll('style').forEach((style) => style.remove());
    sinon.restore();
  });

  it('sets up a marker in a layer of its own, and the accuracy circle from zoom 16', () => {
    userLocation.setup();
    expect(window.pluginCreateHook.calledOnceWith('pluginUserLocation')).to.be.true;
    expect(document.head.querySelector('style').type).to.equal('text/css');
    const { marker, circle, icon, locationLayer, user } = userLocation;
    expect(user).to.deep.equal({ latlng: realL.latLng(0, 0), direction: null });
    expect(marker.getLatLng()).to.equal(user.latlng);
    expect(marker.options).to.include({ icon, zIndexOffset: 300, interactive: false });
    expect(icon.options).to.deep.include({
      className: 'user-location',
      html: '<div class="container res circle"><div class="outer"></div><div class="inner"></div></div>',
    });
    expect(circle.getRadius()).to.equal(40);
    expect(circle.options).to.include({ color: '#ffb900', fillOpacity: 0.25, weight: 1.5, interactive: false });
    expect(window.map.addLayer.calledOnceWith(locationLayer)).to.be.true;
    expect(window.addLayerGroup.calledOnceWith('User location', locationLayer, true)).to.be.true;
    expect(window.map.on.calledOnceWith('zoomend', userLocation.onZoomEnd)).to.be.true;
    expect(locationLayer.hasLayer(circle)).to.be.false;
    expect(window.runHooks.calledOnceWith('pluginUserLocation', { event: 'setup', data: user })).to.be.true;

    zoom = 16;
    userLocation.onZoomEnd();
    expect(locationLayer.hasLayer(circle)).to.be.true;
    zoom = 12;
    userLocation.onZoomEnd();
    expect(locationLayer.hasLayer(circle)).to.be.false;

    window.PLAYER = { team: 'ENLIGHTENED' };
    userLocation.setup();
    expect(userLocation.icon.options.html).to.equal('<div class="container enl circle"><div class="outer"></div><div class="inner"></div></div>');
  });

  describe('locate', () => {
    it('shows the area of the accuracy, up to zoom 17', () => {
      userLocation.locate(35.5, 139.5, 100);
      const bounds = window.map.getBoundsZoom.args[0][0];
      const lat = (180 * 100) / 40075017;
      const lng = lat / Math.cos((Math.PI / 180) * 35.5);
      expect(bounds.getSouthWest().lat).to.be.closeTo(35.5 - lat, 1e-12);
      expect(bounds.getSouthWest().lng).to.be.closeTo(139.5 - lng, 1e-12);
      expect(bounds.getNorthEast().lat).to.be.closeTo(35.5 + lat, 1e-12);
      expect(bounds.getNorthEast().lng).to.be.closeTo(139.5 + lng, 1e-12);
      expect(window.map.setView.calledOnceWith(realL.latLng(35.5, 139.5), 17)).to.be.true;
      expect(userLocation.follow).to.be.false;

      window.map.getBoundsZoom.returns(14);
      userLocation.locate(35.5, 139.5, 100);
      expect(window.map.setView.lastCall.args[1]).to.equal(14);
      userLocation.locate(35.5, 139.5, 100, true);
      expect(window.map.setView.lastCall.args[1]).to.equal(15);
    });

    it('follows the user when already there, until asked again', () => {
      userLocation.locate(35.00005, 139, 10);
      expect(userLocation.follow).to.be.true;
      expect(window.app.setFollowMode.calledOnceWith(true)).to.be.true;

      userLocation.locate(35, 139, 10);
      expect(userLocation.follow).to.be.false;
      expect(window.app.setFollowMode.lastCall.args).to.deep.equal([false]);
      expect(window.map.setView.calledOnce).to.be.true;
    });
  });

  describe('location', () => {
    beforeEach(() => {
      userLocation.setup();
      window.runHooks.resetHistory();
    });

    it('moves the marker, the circle, and the location of Distance to portal', () => {
      window.plugin.distanceToPortal = { updateDistance: sinon.spy() };
      userLocation.onLocationChange(35.1, 139.1);
      const latlng = realL.latLng(35.1, 139.1);
      expect(userLocation.user.latlng).to.deep.equal(latlng);
      expect(userLocation.marker.getLatLng()).to.deep.equal(latlng);
      expect(userLocation.circle.getLatLng()).to.deep.equal(latlng);
      expect(window.plugin.distanceToPortal.currentLoc).to.deep.equal(latlng);
      expect(window.plugin.distanceToPortal.updateDistance.calledOnce).to.be.true;
      expect(window.runHooks.calledOnceWith('pluginUserLocation', { event: 'onLocationChange', data: userLocation.user })).to.be.true;
      expect(window.map.setView.called).to.be.false;
    });

    it('moves the map when following and the user nears its edge', () => {
      userLocation.follow = true;
      userLocation.onLocationChange(35.5, 139.5);
      expect(window.map.setView.called).to.be.false;
      userLocation.onLocationChange(35.9, 139.5);
      expect(window.map.setView.calledOnceWith(realL.latLng(35.9, 139.5))).to.be.true;
    });

    it('takes the location of the browser', () => {
      const change = sinon.stub(userLocation, 'onLocationChange');
      userLocation.onBrowserLocationSuccess({ coords: { latitude: 1, longitude: 2 } });
      expect(change.calledOnceWith(1, 2)).to.be.true;
    });
  });

  describe('direction', () => {
    it('turns the marker into an arrow, and back into a circle', () => {
      userLocation.setup();
      window.runHooks.resetHistory();
      const icon = document.createElement('div');
      icon.innerHTML = userLocation.icon.options.html;
      userLocation.marker._icon = icon;
      const container = icon.querySelector('.container');

      userLocation.onOrientationChange(90);
      expect(userLocation.user.direction).to.equal(90);
      expect(container.className).to.equal('container res arrow');
      expect(container.style.transform).to.equal('rotate(90deg)');
      expect(window.runHooks.calledOnceWith('pluginUserLocation', { event: 'onOrientationChange', data: userLocation.user })).to.be.true;

      userLocation.onOrientationChange(null);
      expect(container.className).to.equal('container res circle');
      expect(container.style.transform).to.equal('');
    });

    it('takes the compass heading of the browser', () => {
      const change = sinon.stub(userLocation, 'onOrientationChange');
      const heading = (event) => {
        change.resetHistory();
        userLocation.onBrowserOrientationChange(event);
        return change.called ? change.args[0][0] : undefined;
      };
      expect(heading({ type: 'deviceorientationabsolute', alpha: 90, absolute: true })).to.equal(270);
      expect(heading({ type: 'deviceorientationabsolute', alpha: 0 })).to.equal(0);
      expect(heading({ type: 'deviceorientationabsolute', alpha: null, webkitCompassHeading: 45 })).to.equal(45);
      expect(heading({ type: 'deviceorientation', alpha: 10, webkitCompassHeading: 400 })).to.equal(40);
      expect(heading({ type: 'deviceorientation', alpha: 30, absolute: true })).to.equal(330);
      expect(heading({ type: 'deviceorientation', alpha: 30, absolute: false })).to.be.undefined;
      expect(heading({ type: 'deviceorientation', alpha: null, absolute: true })).to.be.undefined;
    });
  });

  it('keeps the browser away in the app', async () => {
    const start = sinon.stub(userLocation, 'startBrowserGeolocation');
    await userLocation.initBrowserGeolocation();
    expect(start.called).to.be.false;
    expect(userLocation.getUser()).to.equal(userLocation.user);
  });
});
