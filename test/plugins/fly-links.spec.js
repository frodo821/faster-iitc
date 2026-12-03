import { describe, it, beforeEach, afterEach } from 'mocha';
import { expect } from 'chai';
import sinon from 'sinon';

/* global L */
/* eslint-disable no-unused-expressions */

window.plugin = window.plugin || {};
await import('../../plugins/fly-links.js');

const flyLinks = window.plugin.flyLinks;

// a layer group that keeps what is drawn into it
const group = () => ({
  drawn: [],
  clearLayers() {
    this.drawn = [];
  },
});

const point = (x, y) => ({
  x,
  y,
  clone() {
    return point(x, y);
  },
});

// portals at the given screen points, with their position named after them
const setPortals = (points) => {
  window.portals = {};
  points.forEach(([x, y], i) => {
    window.portals[`p${i}`] = { _point: point(x, y), _latlng: `${x},${y}`, getLatLng: () => ({ x, y }) };
  });
};

const edgesOf = () => flyLinks.linksLayerGroup.drawn.map((link) => link.latlngs.join(' - ')).sort();
const fieldsOf = () => flyLinks.fieldsLayerGroup.drawn.map((field) => [field.latlngs.join(' '), field.style.fillOpacity]);

describe('fly-links', () => {
  let drawTools;

  beforeEach(() => {
    drawTools = window.plugin.drawTools;
    delete window.plugin.drawTools;
    flyLinks.linksLayerGroup = group();
    flyLinks.fieldsLayerGroup = group();
    window.map.hasLayer = sinon.stub().returns(true);
    sinon.stub(window.map, 'getBounds').returns({ contains: () => true });
    L.polyline = (latlngs, style) => ({ latlngs, style, addTo: (layers) => layers.drawn.push({ latlngs, style }) });
    L.polygon = L.polyline;
  });

  afterEach(() => {
    sinon.restore();
    delete window.map.hasLayer;
    delete L.polyline;
    delete L.polygon;
    delete window.portals;
    if (drawTools) window.plugin.drawTools = drawTools;
  });

  it('draws nothing while both layers are off', () => {
    window.map.hasLayer.returns(false);
    setPortals([
      [0, 0],
      [10, 0],
      [0, 10],
    ]);
    flyLinks.updateLayer();
    expect(flyLinks.linksLayerGroup.drawn).to.be.empty;
  });

  it('links a triangle around a portal inside into three fields', () => {
    setPortals([
      [0, 0],
      [100, 0],
      [50, 80],
      [50, 30],
    ]);
    flyLinks.updateLayer();

    expect(edgesOf()).to.deep.equal(['0,0 - 100,0', '0,0 - 50,30', '0,0 - 50,80', '100,0 - 50,30', '100,0 - 50,80', '50,80 - 50,30']);
    expect(
      fieldsOf()
        .map(([corners]) => corners)
        .sort()
    ).to.deep.equal(['0,0 100,0 50,30', '100,0 50,80 50,30', '50,80 0,0 50,30']);
    // a field is more opaque the deeper it is nested
    expect(fieldsOf().map(([, opacity]) => opacity)).to.deep.equal([1 - 0.85 * 0.85, 1 - 0.85 * 0.85, 1 - 0.85 * 0.85]);
    expect(flyLinks.linksLayerGroup.drawn[0].style).to.deep.equal({
      color: '#FF0000',
      opacity: 1,
      weight: 1.5,
      interactive: false,
      smoothFactor: 10,
      dashArray: [6, 4],
    });
    expect(flyLinks.fieldsLayerGroup.drawn[0].style).to.include({ stroke: false, fill: true, fillColor: '#FF0000', interactive: false });
  });

  it('splits a square into two fields', () => {
    setPortals([
      [0, 0],
      [10, 0],
      [10, 10],
      [0, 10],
    ]);
    flyLinks.updateLayer();

    expect(flyLinks.linksLayerGroup.drawn).to.have.length(5);
    expect(flyLinks.fieldsLayerGroup.drawn).to.have.length(2);
  });

  it('keeps to the portals in view', () => {
    window.map.getBounds.returns({ contains: (p) => p.x <= 100 });
    setPortals([
      [0, 0],
      [100, 0],
      [50, 80],
      [500, 500],
    ]);
    flyLinks.updateLayer();

    expect(edgesOf()).to.deep.equal(['0,0 - 100,0', '0,0 - 50,80', '100,0 - 50,80']);
    expect(fieldsOf()).to.deep.equal([['0,0 100,0 50,80', 1 - 0.85]]);
  });

  it('gives up on too many portals, and draws nothing for too few', () => {
    setPortals(Array.from({ length: flyLinks.MAX_PORTALS_TO_LINK }, (_, i) => [i, i * i]));
    flyLinks.updateLayer();
    expect(flyLinks.linksLayerGroup.drawn).to.be.empty;

    setPortals([
      [0, 0],
      [1, 1],
    ]);
    flyLinks.updateLayer();
    expect(flyLinks.linksLayerGroup.drawn).to.be.empty;
  });

  it('keeps the lines drawn with draw tools', () => {
    setPortals([
      [0, 0],
      [10, 0],
      [10, 10],
      [0, 10],
    ]);
    flyLinks.updateLayer();
    expect(edgesOf()).to.deep.equal(['0,0 - 0,10', '0,0 - 10,0', '10,0 - 0,10', '10,0 - 10,10', '10,10 - 0,10']);

    // a line drawn along the other diagonal is kept: the fields are split along it
    L.GeodesicPolyline = function () {};
    const line = Object.assign(new L.GeodesicPolyline(), { _rings: [[point(0, 0), point(10, 10)]] });
    window.plugin.drawTools = { drawnItems: { eachLayer: (callback) => callback(line) } };
    flyLinks.updateLayer();
    delete L.GeodesicPolyline;

    expect(edgesOf()).to.deep.equal(['0,0 - 0,10', '0,0 - 10,0', '0,0 - 10,10', '10,0 - 10,10', '10,10 - 0,10']);
  });

  it('makes edges and triangles of plain constructors', () => {
    expect(new flyLinks.Edge('a', 'b', 1)).to.deep.equal({ a: 'a', b: 'b', depth: 1 });
    expect(new flyLinks.Triangle('a', 'b', 'c', 2)).to.deep.equal({ a: 'a', b: 'b', c: 'c', depth: 2 });
  });
});
