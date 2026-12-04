import { describe, it, before, after, beforeEach, afterEach } from 'mocha';
import { expect } from 'chai';
import { realLeaflet, createMap, canvasIconLayer, topmostCanvas } from './_leaflet.js';
import { expected } from './deviations.js';

/* global IITC */
/* eslint-disable no-unused-expressions */

/**
 * Boundary of the renderer that portals, links and fields are drawn with, as plugins see it through the paths:
 * the screen point of circle markers, which path a click on the map reaches, and the path methods plugins call.
 *
 * Upstream draws them in the Leaflet canvas renderer of the map (`preferCanvas`); the renderers of the fork run
 * the same specs, so that plugins see no difference. Real Leaflet runs here, in a DOM of its own.
 * Baseline: upstream (see ./deviations.js).
 */

const { L, window: win } = realLeaflet();
const CanvasIconLayer = canvasIconLayer(L, win);

// the renderers of the fork, when there are any; their modules are built with the real Leaflet
const renderers = [{ name: 'L.Canvas (upstream)', create: () => L.canvas(), eventTarget: (r) => r._container }];
{
  const stubL = globalThis.L;
  globalThis.L = L;
  globalThis.IITC.map ||= {};
  try {
    await import('../../core/external/rbush.min.js');
    await import('../../core/code/map_vectors.js');
    await import('../../core/code/map_vectors_gl.js');
  } catch {
    // upstream, or a renderer not written yet
  } finally {
    globalThis.L = stubL;
  }
  // events reach the vector layers through the map container
  const fromMap = (r) => r._map.getContainer();
  // kept here: other specs replace IITC.map when they load core/code/map.js
  const { VectorLayer, GLVectorLayer } = IITC.map;
  if (VectorLayer) renderers.push({ name: 'IITC.map.VectorLayer', create: () => new VectorLayer(), eventTarget: fromMap });
  if (GLVectorLayer) renderers.push({ name: 'IITC.map.GLVectorLayer', create: () => new GLVectorLayer(), eventTarget: fromMap });
}

const PORTAL = [36.1, 140.1];
const NEAR = [36.1003, 140.1004];

for (const { name, create, eventTarget } of renderers)
  describe(`boundary: path renderer ${name}`, () => {
    let stubL;
    let map;
    let renderer;
    let mapClicks;

    before(() => {
      stubL = globalThis.L;
      globalThis.L = L;
    });
    after(() => {
      globalThis.L = stubL;
    });

    beforeEach(() => {
      map = createMap(L, win);
      renderer = create();
      mapClicks = [];
      map.on('click', (e) => mapClicks.push(e));
    });
    afterEach(() => {
      map.remove();
    });

    const marker = (latlng, options) => L.circleMarker(latlng, { radius: 10, weight: 2, renderer, ...options }).addTo(map);

    // a DOM event at the container point of a latlng, plus an offset in pixels
    const fire = (type, latlng, dx = 0, dy = 0) => {
      const point = map.latLngToContainerPoint(latlng);
      const event = new win.MouseEvent(type, {
        clientX: point.x + dx,
        clientY: point.y + dy,
        bubbles: true,
        cancelable: true,
        button: type === 'contextmenu' ? 2 : 0,
      });
      eventTarget(renderer).dispatchEvent(event);
    };

    const clicksOf = (layer) => {
      const got = [];
      layer.on('click', (e) => got.push(e));
      return got;
    };

    it('gives circle markers the layer point of their position', () => {
      const m = marker(PORTAL);
      expect(m._point).to.deep.equal(map.latLngToLayerPoint(PORTAL));
    });

    it('projects circle markers again after a zoom', () => {
      const m = marker(PORTAL);
      map.setZoom(17, { animate: false });
      expect(m._point).to.deep.equal(map.latLngToLayerPoint(PORTAL));
      map.setView(NEAR, 12, { animate: false });
      expect(m._point).to.deep.equal(map.latLngToLayerPoint(PORTAL));
    });

    it('projects a circle marker again when it moves', () => {
      const m = marker(PORTAL);
      m.setLatLng(NEAR);
      expect(m._point).to.deep.equal(map.latLngToLayerPoint(NEAR));
    });

    it('sends a click on a circle marker to the marker, with its position', () => {
      const m = marker(PORTAL);
      const clicks = clicksOf(m);
      fire('click', PORTAL);
      expect(clicks).to.have.length(1);
      expect(clicks[0].target).to.equal(m);
      expect(clicks[0].latlng.distanceTo(L.latLng(PORTAL))).to.be.below(1);
    });

    it('hits within the radius plus half the stroke, and nothing beyond', () => {
      const m = marker(PORTAL);
      const clicks = clicksOf(m);
      fire('click', PORTAL, 10, 0);
      expect(clicks).to.have.length(1);
      fire('click', PORTAL, 0, 13);
      expect(clicks).to.have.length(1);
      expect(mapClicks.length).to.be.at.least(1);
    });

    it('takes the stroke and radius of setStyle and setRadius into the hit area', () => {
      const m = marker(PORTAL);
      const clicks = clicksOf(m);
      fire('click', PORTAL, 14, 0);
      expect(clicks).to.have.length(0);
      m.setRadius(14);
      fire('click', PORTAL, 14, 0);
      expect(clicks).to.have.length(1);
      m.setRadius(10);
      m.setStyle({ weight: 10 });
      fire('click', PORTAL, 14, 0);
      expect(clicks).to.have.length(2);
    });

    it('sends a click to the topmost of overlapping markers: the last added, or the one brought to front', () => {
      const below = marker(PORTAL);
      const above = marker(PORTAL);
      const belowClicks = clicksOf(below);
      const aboveClicks = clicksOf(above);
      fire('click', PORTAL);
      expect([belowClicks.length, aboveClicks.length]).to.deep.equal([0, 1]);
      below.bringToFront();
      fire('click', PORTAL);
      expect([belowClicks.length, aboveClicks.length]).to.deep.equal([1, 1]);
      below.bringToBack();
      fire('click', PORTAL);
      expect([belowClicks.length, aboveClicks.length]).to.deep.equal([1, 2]);
    });

    it('passes over markers that are not interactive', () => {
      const live = marker(PORTAL);
      const inert = marker(PORTAL, { interactive: false });
      const liveClicks = clicksOf(live);
      const inertClicks = clicksOf(inert);
      fire('click', PORTAL);
      expect([liveClicks.length, inertClicks.length]).to.deep.equal([1, 0]);
    });

    it('stops sending clicks to a removed marker, and sends them again once it is back', () => {
      const m = marker(PORTAL);
      const clicks = clicksOf(m);
      m.remove();
      fire('click', PORTAL);
      expect(clicks).to.have.length(0);
      expect(mapClicks.length).to.be.at.least(1);
      m.addTo(map);
      fire('click', PORTAL);
      expect(clicks).to.have.length(1);
    });

    it('hits a marker at its new screen position after a pan', () => {
      const m = marker(PORTAL);
      const clicks = clicksOf(m);
      map.panBy([120, -80], { animate: false });
      expect(m._point).to.deep.equal(map.latLngToLayerPoint(PORTAL));
      fire('click', PORTAL);
      expect(clicks).to.have.length(1);
    });

    it('sends dblclick and contextmenu to the marker', () => {
      const m = marker(PORTAL);
      const got = [];
      m.on('dblclick contextmenu', (e) => got.push(e.type));
      fire('dblclick', PORTAL);
      fire('contextmenu', PORTAL);
      expect(got).to.deep.equal(['dblclick', 'contextmenu']);
    });

    it('draws polylines and polygons through the path methods plugins call', () => {
      const latlngs = [PORTAL, NEAR, [36.0998, 140.1006]];
      const line = L.polyline(latlngs.slice(0, 2), { renderer, interactive: false, weight: 2 }).addTo(map);
      const poly = L.polygon(latlngs, { renderer, interactive: false, stroke: false, fillOpacity: 0.25 }).addTo(map);
      expect(map.hasLayer(line) && map.hasLayer(poly)).to.be.true;
      expect(poly.getBounds().contains(NEAR)).to.be.true;

      line.setStyle({ color: '#f00', opacity: 0.5 });
      poly.setStyle({ fillColor: '#0f0' });
      line.setLatLngs([PORTAL, [36.101, 140.101]]);
      line.bringToFront();
      poly.bringToBack();
      line.redraw();
      map.setZoom(16, { animate: false });
      expect(line.getLatLngs()[1].equals(L.latLng(36.101, 140.101))).to.be.true;

      line.remove();
      poly.remove();
      expect(map.hasLayer(line) || map.hasLayer(poly)).to.be.false;
    });

    // the ornaments are a canvas icon layer, set up before the portals are drawn: its canvas covers the view
    it('sends a tap on a marker to it, over the canvas of the ornaments', () => {
      const ornaments = new CanvasIconLayer().addTo(map);
      ornaments.addMarker(L.marker(NEAR, { icon: L.icon({ iconUrl: 'data:,', iconSize: [30, 30] }), interactive: false }));
      const m = marker(PORTAL);
      const clicks = clicksOf(m);
      const point = map.latLngToContainerPoint(PORTAL);
      topmostCanvas(map).dispatchEvent(new win.MouseEvent('click', { clientX: point.x, clientY: point.y, bubbles: true, cancelable: true }));
      expect(clicks).to.have.length(1);
    });

    it('sends a click through shapes that are not interactive, to a marker or to the map', () => {
      const poly = L.polygon([PORTAL, [36.103, 140.104], [36.098, 140.106]], { renderer, interactive: false }).addTo(map);
      const m = marker(PORTAL);
      const clicks = clicksOf(m);
      const polyClicks = clicksOf(poly);
      fire('click', PORTAL);
      fire('click', [36.1003, 140.1033]);
      expect([clicks.length, polyClicks.length]).to.deep.equal([1, 0]);
      expect(mapClicks.length).to.be.at.least(1);
    });
  });

/**
 * The renderers of the paths plugins draw: the default renderer of the map (a Leaflet canvas with `preferCanvas`)
 * and those plugins make with L.canvas(). Unlike the portals, their paths may be any polyline, polygon or circle,
 * interactive or not, and plugins read their screen geometry.
 */
const pluginRenderers = [{ name: 'L.canvas() (upstream)', create: () => L.canvas(), eventTarget: (r) => r._container }];
{
  const { GLVectorLayer } = IITC.map;
  if (GLVectorLayer && GLVectorLayer.forPlugins) {
    pluginRenderers.push({ name: 'IITC.map.GLVectorLayer.forPlugins()', create: () => GLVectorLayer.forPlugins(), eventTarget: (r) => r._map.getContainer() });
  }
}

const A = [36.1, 140.1];
const B = [36.1, 140.104];
const C = [36.103, 140.102];

for (const { name, create, eventTarget } of pluginRenderers) {
  describe(`boundary: plugin path renderer ${name}`, () => {
    let stubL;
    let map;
    let renderer;
    let mapClicks;

    before(() => {
      stubL = globalThis.L;
      globalThis.L = L;
    });
    after(() => {
      globalThis.L = stubL;
    });
    beforeEach(() => {
      map = createMap(L, win);
      renderer = create();
      mapClicks = [];
      map.on('click', (e) => mapClicks.push(e));
    });
    afterEach(() => {
      map.remove();
    });

    const fire = (type, latlng, dx = 0, dy = 0) => {
      const point = map.latLngToContainerPoint(latlng);
      eventTarget(renderer).dispatchEvent(new win.MouseEvent(type, { clientX: point.x + dx, clientY: point.y + dy, bubbles: true, cancelable: true }));
    };
    const clicksOf = (layer) => {
      const got = [];
      layer.on('click', (e) => got.push(e));
      return got;
    };
    const projected = (latlngs) => latlngs.map((ll) => xy(map.latLngToLayerPoint(ll)));
    // the points of the parts, without the clip codes Leaflet leaves on them
    const xy = (p) => ({ x: p.x, y: p.y });
    const partsOf = (layer) => layer._parts.map((part) => part.map(xy));
    const midpoint = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];

    it('keeps the screen geometry of lines and polygons, as Leaflet projects and clips it', () => {
      const line = L.polyline([A, B], { renderer }).addTo(map);
      const poly = L.polygon([A, B, C], { renderer }).addTo(map);
      expect(partsOf(line)).to.deep.equal([projected([A, B])]);
      expect(partsOf(poly)).to.deep.equal([projected([A, B, C])]);
      map.setZoom(16, { animate: false });
      expect(partsOf(line)).to.deep.equal([projected([A, B])]);
      map.panBy([200, 100], { animate: false });
      expect(partsOf(poly)).to.deep.equal([projected([A, B, C])]);
      line.setLatLngs([A, C]);
      expect(partsOf(line)).to.deep.equal([projected([A, C])]);
      expect(line._pxBounds.contains(map.latLngToLayerPoint(C))).to.be.true;
    });

    it('sends a click on an interactive line to it, within half its weight', () => {
      const line = L.polyline([A, B], { renderer, weight: 6 }).addTo(map);
      const clicks = clicksOf(line);
      fire('click', midpoint(A, B));
      fire('click', midpoint(A, B), 0, 2);
      expect(clicks).to.have.length(2);
      fire('click', midpoint(A, B), 0, 12);
      expect(clicks).to.have.length(2);
      expect(mapClicks.length).to.be.at.least(1);
      line.setStyle({ weight: 30 });
      fire('click', midpoint(A, B), 0, 12);
      expect(clicks).to.have.length(3);
    });

    it('sends a click inside an interactive polygon to it, and one outside to the map', () => {
      const poly = L.polygon([A, B, C], { renderer }).addTo(map);
      const clicks = clicksOf(poly);
      fire('click', [36.101, 140.102]);
      expect(clicks).to.have.length(1);
      fire('click', [36.099, 140.102]);
      expect(clicks).to.have.length(1);
      expect(mapClicks.length).to.be.at.least(1);
    });

    it('hits an L.Circle within its radius in meters, at any zoom', () => {
      const circle = L.circle(A, { renderer, radius: 100 }).addTo(map);
      const clicks = clicksOf(circle);
      const r = () => circle._radius;
      fire('click', A, r() * 0.8, 0);
      fire('click', A, r() * 1.3 + 3, 0);
      expect(clicks).to.have.length(1);
      map.setZoom(17, { animate: false });
      expect(r()).to.be.above(20);
      fire('click', A, r() * 0.8, 0);
      expect(clicks).to.have.length(2);
      circle.setRadius(300);
      fire('click', A, r() * 0.9, 0);
      expect(clicks).to.have.length(3);
    });

    it('sends a click to the topmost of overlapping paths of any kind: the last added, or the one brought to front', () => {
      const marker = L.circleMarker(midpoint(A, B), { renderer, radius: 10 }).addTo(map);
      const poly = L.polygon([A, B, C], { renderer }).addTo(map);
      const markerClicks = clicksOf(marker);
      const polyClicks = clicksOf(poly);
      const inBoth = [midpoint(A, B)[0] + 0.00005, midpoint(A, B)[1]];
      fire('click', inBoth);
      expect([markerClicks.length, polyClicks.length]).to.deep.equal([0, 1]);
      marker.bringToFront();
      fire('click', inBoth);
      expect([markerClicks.length, polyClicks.length]).to.deep.equal([1, 1]);
      marker.bringToBack();
      fire('click', inBoth);
      expect([markerClicks.length, polyClicks.length]).to.deep.equal([1, 2]);
    });

    it('passes over paths that are not interactive, and stops hitting removed ones', () => {
      const inert = L.polygon([A, B, C], { renderer, interactive: false }).addTo(map);
      const live = L.polyline([A, B], { renderer, weight: 6 }).addTo(map);
      const inertClicks = clicksOf(inert);
      const liveClicks = clicksOf(live);
      fire('click', [36.101, 140.102]);
      fire('click', midpoint(A, B));
      expect([inertClicks.length, liveClicks.length]).to.deep.equal([0, 1]);
      live.remove();
      fire('click', midpoint(A, B));
      expect(liveClicks).to.have.length(1);
    });

    it('opens the popup bound to a path on a click', () => {
      const poly = L.polygon([A, B, C], { renderer }).addTo(map);
      poly.bindPopup('field');
      fire('click', [36.101, 140.102]);
      expect(poly.isPopupOpen()).to.be.true;
    });
  });
}

describe('boundary: L.CanvasIconLayer', () => {
  let map;

  beforeEach(() => {
    map = createMap(L, win);
  });

  afterEach(() => {
    map.remove();
  });

  it('sends a click on an interactive icon to the icon', () => {
    const layer = new CanvasIconLayer().addTo(map);
    const at = [36.1, 140.1];
    const icon = L.marker(at, { icon: L.icon({ iconUrl: 'data:,', iconSize: [30, 30] }) });
    layer.addMarker(icon);
    const iconClicks = [];
    icon.on('click', (event) => iconClicks.push(event));
    const errors = [];
    const onError = (event) => {
      errors.push(event.error);
      event.preventDefault();
    };
    win.addEventListener('error', onError);
    try {
      const point = map.latLngToContainerPoint(at);
      topmostCanvas(map).dispatchEvent(new win.MouseEvent('click', { clientX: point.x, clientY: point.y, bubbles: true, cancelable: true }));
    } finally {
      win.removeEventListener('error', onError);
    }
    expect({ icon: iconClicks.length, threw: errors.length > 0 }).to.deep.equal(expected('canvasIconClick'));
  });
});
